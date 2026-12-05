import { addDays, InvalidArgumentError, todayInTz } from '@stock-sdk/core/core';
import type { RouteOptions, SourceRouter } from '@stock-sdk/core/router';
import type { MarketStatus, SupportedMarket, TradingCalendarService } from '@stock-sdk/core/sdk/index';
import { getPublishedSession, marketTimeZone } from '../adapters/exchangeSchedules';
import type { TradingSession, TradingSessionsOptions } from '../dataTypes';
import { requireDate } from '../dateRange';

export interface CalendarInput {
  market: SupportedMarket;
  dates: string[];
}

/** Node exchange sessions and holiday-aware synchronous status. */
export class NodeCalendarService {
  constructor(private readonly router: SourceRouter, private readonly base: TradingCalendarService) {}

  async sessions(options: TradingSessionsOptions, route?: RouteOptions): Promise<TradingSession[]> {
    const { market = 'A' } = options;
    if (market !== 'A' && market !== 'HK' && market !== 'US') throw new InvalidArgumentError('market must be A, HK or US');
    const start = requireDate(options.startDate, 'startDate');
    const end = requireDate(options.endDate ?? start, 'endDate');
    if (end < start) throw new InvalidArgumentError('startDate must be on or before endDate');
    const length = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
    if (length > 366) throw new InvalidArgumentError('calendar.sessions supports up to 366 days per request');
    const dates = Array.from({ length }, (_, index) => addDays(start, index));
    return this.router.execute<CalendarInput, TradingSession[]>('calendar.sessions', { market, dates }, route);
  }

  marketStatus(market: SupportedMarket = 'A', now: Date = new Date()): MarketStatus {
    const session = getPublishedSession(market, todayInTz(marketTimeZone(market), now.getTime()));
    if (!session) return this.base.getMarketStatus(market, now);
    const { periods } = session;
    if (periods.length === 0) return 'closed';
    const time = now.getTime();
    if (time < periods[0].openTimestamp) return 'pre_market';
    if (time >= periods[periods.length - 1].closeTimestamp) return 'after_hours';
    return periods.some(({ openTimestamp, closeTimestamp }) => openTimestamp <= time && time < closeTimestamp) ? 'open' : 'lunch_break';
  }
}
