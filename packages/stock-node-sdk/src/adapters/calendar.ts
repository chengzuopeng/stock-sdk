import { UpstreamError } from '@stock-sdk/core/core';
import { tencent } from '@stock-sdk/core/providers';
import type { SourceAdapter } from '@stock-sdk/core/router';
import type { TradingSession } from '../dataTypes';
import { isoDate } from '../dateRange';
import type { CalendarInput } from '../services/nodeCalendarService';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { buildTradingSession, getPublishedSession, hasPublishedSchedule } from './exchangeSchedules';

/** Exchange-published schedules and the LinkDiary A-share historical calendar. */
export function createCalendarAdapters(client: NodeHttpClient): SourceAdapter<unknown, unknown>[] {
  const fields = new Set(['market', 'date', 'tz', 'kind', 'periods']);
  const official: SourceAdapter<CalendarInput, TradingSession[]>[] = [
    { market: 'A', provider: 'sse' },
    { market: 'HK', provider: 'hkex' },
    { market: 'US', provider: 'nyse' },
  ].map(({ market, provider }) => ({
    id: `${provider}:calendar.sessions`, capability: 'calendar.sessions', provider, priority: 10,
    providedFields: fields,
    supports: (input) => market === input.market && input.dates.every((date) => hasPublishedSchedule(input.market, date)),
    fetch: async (input) => input.dates.map((date) => {
      const session = market === input.market && getPublishedSession(input.market, date);
      if (!session) throw new UpstreamError(`Exchange schedule unavailable for ${input.market} ${date}`);
      return session;
    }),
  }));
  const historical: SourceAdapter<CalendarInput, TradingSession[]> = {
    id: 'linkdiary:calendar.sessions', capability: 'calendar.sessions', provider: 'linkdiary', priority: 20,
    providedFields: fields,
    supports: ({ market }) => market === 'A',
    fetch: async ({ market, dates }) => {
      if (market !== 'A') throw new UpstreamError(`Historical A-share calendar unavailable for ${market}`);
      const calendar = (await tencent.getTradingCalendar(client)).map(isoDate).filter((date) => date !== null).sort();
      if (calendar.length === 0 || dates[0] < calendar[0] || dates[dates.length - 1] > calendar[calendar.length - 1]) {
        throw new UpstreamError('Requested dates are outside the historical A-share calendar', 'linkdiary');
      }
      const openDates = new Set(calendar);
      return dates.map((date) => buildTradingSession(market, date, openDates.has(date) ? 'regular' : 'closed', 'linkdiary'));
    },
  };
  return [...official, historical] as SourceAdapter<unknown, unknown>[];
}
