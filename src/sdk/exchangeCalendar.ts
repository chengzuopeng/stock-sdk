import type { SupportedMarket } from './tradingCalendarService';

// Cash equities only. Keep published exchange years in sync with the standalone
// Node SDK (src/adapters/exchangeSchedules.ts and sseCalendar.ts, e5c0fb3).
interface YearSchedule {
  closed: readonly string[];
  halfDays?: readonly string[];
}

const SSE: Readonly<Record<string, YearSchedule>> = {
  '2024': {
    // https://www.sse.com.cn/disclosure/announcement/general/c/c_20231226_5733939.shtml
    closed: ['01-01', '02-09/02-17', '04-04/04-06', '05-01/05-05', '06-10', '09-15/09-17', '10-01/10-07'],
  },
  '2025': {
    // https://www.sse.com.cn/disclosure/announcement/general/c/c_20241223_10767108.shtml
    closed: ['01-01', '01-28/02-04', '04-04/04-06', '05-01/05-05', '05-31/06-02', '10-01/10-08'],
  },
  '2026': {
    // https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20251222_10802510.shtml
    closed: ['01-01/01-03', '02-15/02-23', '04-04/04-06', '05-01/05-05', '06-19', '09-25', '10-01/10-07'],
  },
  '2027': {
    // https://www.sse.com.cn/disclosure/announcement/general/c/c_20261223_10841920.shtml
    closed: ['01-01/01-03', '02-05/02-13', '04-03/04-05', '05-01/05-05', '06-09', '09-15', '10-01/10-07'],
  },
};

const HKEX: Readonly<Record<string, YearSchedule>> = {
  // HKEX CT/079/23
  '2024': {
    closed: ['01-01', '02-12', '02-13', '03-29', '04-01', '04-04', '05-01', '05-15', '06-10', '07-01', '09-18', '10-01', '10-11', '12-25', '12-26'],
    halfDays: ['02-09', '12-24', '12-31'],
  },
  // HKEX CT/063/24
  '2025': {
    closed: ['01-01', '01-29/01-31', '04-04', '04-18', '04-21', '05-01', '05-05', '07-01', '10-01', '10-07', '10-29', '12-25', '12-26'],
    halfDays: ['01-28', '12-24', '12-31'],
  },
  // HKEX CT/075/25
  '2026': {
    closed: ['01-01', '02-17/02-19', '04-03', '04-06', '04-07', '05-01', '05-25', '06-19', '07-01', '10-01', '10-19', '12-25'],
    halfDays: ['02-16', '12-24', '12-31'],
  },
  // HKEX CT/077/26
  '2027': {
    closed: ['01-01', '02-08', '02-09', '03-26', '03-29', '04-05', '05-13', '06-09', '07-01', '09-16', '10-01', '10-08', '12-27'],
    halfDays: ['02-05', '12-24', '12-31'],
  },
};

const NYSE: Readonly<Record<string, YearSchedule>> = {
  // ICE 2024–2026 Holiday and Early Closings Calendar and January 9, 2025 closure notice.
  '2024': {
    closed: ['01-01', '01-15', '02-19', '03-29', '05-27', '06-19', '07-04', '09-02', '11-28', '12-25'],
    halfDays: ['07-03', '11-29', '12-24'],
  },
  '2025': {
    closed: ['01-01', '01-09', '01-20', '02-17', '04-18', '05-26', '06-19', '07-04', '09-01', '11-27', '12-25'],
    halfDays: ['07-03', '11-28', '12-24'],
  },
  // https://www.nyse.com/trade/hours-calendars
  '2026': {
    closed: ['01-01', '01-19', '02-16', '04-03', '05-25', '06-19', '07-03', '09-07', '11-26', '12-25'],
    halfDays: ['11-27', '12-24'],
  },
  '2027': {
    closed: ['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24'],
    halfDays: ['11-26'],
  },
  '2028': {
    closed: ['01-17', '02-21', '04-14', '05-29', '06-19', '07-04', '09-04', '11-23', '12-25'],
    halfDays: ['07-03', '11-24'],
  },
};

const calendars = { A: SSE, HK: HKEX, US: NYSE };

/** Exchange-specific exceptions for a local YYYY-MM-DD. Weekends are checked by the caller. */
export function sessionException(market: SupportedMarket, date: string): 'closed' | 'half_day' | undefined {
  const year = calendars[market][date.slice(0, 4)];
  if (!year) return;
  const day = date.slice(5);
  for (const range of year.closed) {
    const [start, end = start] = range.split('/');
    if (start <= day && day <= end) return 'closed';
  }
  if (year.halfDays?.includes(day)) return 'half_day';
}
