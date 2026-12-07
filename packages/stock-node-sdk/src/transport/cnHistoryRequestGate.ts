import {
  AbortedError,
  getSdkErrorCode,
  HttpError,
  RateLimiter,
} from '@stock-sdk/core/core';
import { raceWithAbort } from '@stock-sdk/core/core/abort';
import { CircuitBreaker, CircuitBreakerError } from '@stock-sdk/core/core/circuitBreaker';
import type { RequestAttemptPolicy } from '@stock-sdk/core/core/request';

const COOLDOWN_MS = 30_000;

/** Shares one request queue, limiter and circuit across a provider's CN history calls. */
export class CnHistoryRequestGate {
  private readonly limiter = new RateLimiter({ requestsPerSecond: 5, maxBurst: 1 });
  private readonly circuit = new CircuitBreaker({ failureThreshold: 3, resetTimeout: COOLDOWN_MS });
  private tail: Promise<void> = Promise.resolve();

  forCall(limitToOneNetworkRetry: boolean): RequestAttemptPolicy {
    let remaining = 1;
    return {
      run: (request, signal) => this.run(request, signal),
      allowRetry: (error) => {
        const code = getSdkErrorCode(error);
        if (code === 'RATE_LIMITED' || this.circuit.getState() !== 'CLOSED') return false;
        if (!limitToOneNetworkRetry) return true;
        if (code !== 'NETWORK_ERROR' || remaining === 0) return false;
        remaining--;
        return true;
      },
    };
  }

  private async run<T>(request: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    const turn = new Promise<void>((resolve) => { release = resolve; });
    this.tail = previous.then(() => turn);

    try {
      await raceWithAbort(signal, previous).catch(() => { throw new AbortedError(); });
      if (signal?.aborted) throw new AbortedError();
      if (!this.circuit.canRequest()) throw new CircuitBreakerError('A-share history source is cooling down');

      try {
        await this.limiter.acquire(signal).catch((error: unknown) => {
          if (signal?.aborted) throw new AbortedError();
          throw error;
        });
        const result = await request();
        this.circuit.recordSuccess();
        return result;
      } catch (error) {
        const code = getSdkErrorCode(error) ?? 'NETWORK_ERROR';
        if (code === 'ABORTED') {
          this.circuit.releaseProbe();
        } else if (error instanceof HttpError && error.status === 429) {
          this.circuit.recordFailure(error.retryAfterMs ?? COOLDOWN_MS);
        } else if (code === 'NETWORK_ERROR' || code === 'TIMEOUT') {
          this.circuit.recordFailure();
        } else {
          this.circuit.recordSuccess();
        }
        throw error;
      }
    } finally {
      release();
    }
  }
}
