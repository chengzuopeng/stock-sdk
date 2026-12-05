import { InvalidArgumentError } from '@stock-sdk/core/core';

/** Normalize a calendar date without rolling invalid month/day combinations forward. */
export function isoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(value);
  if (!match || (value.length !== 8 && value.length !== 10)) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  const epoch = Date.parse(date);
  return Number.isFinite(epoch) && new Date(epoch).toISOString().slice(0, 10) === date ? date : null;
}

/** Require a YYYY-MM-DD or YYYYMMDD input. */
export function requireDate(value: unknown, name: string): string {
  const date = isoDate(value);
  if (!date) throw new InvalidArgumentError(`${name} must be a valid date in YYYY-MM-DD or YYYYMMDD format`);
  return date;
}

/** Validate optional inclusive date bounds for Node data queries. */
export function resolveDateRange<T extends { startDate?: string; endDate?: string }>(options: T): T {
  const startDate = options.startDate === undefined ? undefined : requireDate(options.startDate, 'startDate');
  const endDate = options.endDate === undefined ? undefined : requireDate(options.endDate, 'endDate');
  if (startDate && endDate && startDate > endDate) throw new InvalidArgumentError('startDate must be on or before endDate');
  return { ...options, startDate, endDate };
}
