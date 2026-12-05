import { toNumberSafe, UpstreamError } from '@stock-sdk/core/core';
import type { SourceAdapter } from '@stock-sdk/core/router';
import type { FxRate, FxRatesOptions, MacroObservation, MacroSeriesOptions } from '../dataTypes';
import { isoDate } from '../dateRange';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const ECB_BASE = 'https://data-api.ecb.europa.eu/service/data/EXR';
const FRED_URL = 'https://api.stlouisfed.org/fred/series/observations';
const FRED_LIMIT = 100_000;

function csvCells(line: string): string[] {
  return Array.from(`,${line}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g), ([, quoted, plain]) =>
    quoted === undefined ? plain : quoted.replace(/""/g, '"'));
}

async function fetchEcbCurrency(client: NodeHttpClient, code: string, options: FxRatesOptions): Promise<Map<string, number>> {
  const params = new URLSearchParams({ startPeriod: options.startDate, endPeriod: options.endDate, format: 'csvdata', detail: 'dataonly' });
  const url = `${ECB_BASE}/D.${code}.EUR.SP00.A?${params}`;
  const csv = await client.get<string>(url, { provider: 'ecb', hostFallback: false });
  const rates = new Map<string, number>();
  if (!csv.trim()) return rates;
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const columns = csvCells(header.replace(/^\uFEFF/, ''));
  const time = columns.indexOf('TIME_PERIOD');
  const value = columns.indexOf('OBS_VALUE');
  if (time === -1 || value === -1) throw new UpstreamError('Invalid ECB EXR CSV schema', 'ecb', url);
  for (const row of rows) {
    const cells = csvCells(row);
    const date = isoDate(cells[time]);
    const rate = toNumberSafe(cells[value]);
    if (date && date >= options.startDate && date <= options.endDate && rate !== null && rate > 0) rates.set(date, rate);
  }
  return rates;
}

async function fetchFx(client: NodeHttpClient, options: FxRatesOptions): Promise<FxRate[]> {
  const { base, quote } = options;
  const [baseRates, quoteRates] = await Promise.all([
    base === 'EUR' ? undefined : fetchEcbCurrency(client, base, options),
    quote === 'EUR' ? undefined : fetchEcbCurrency(client, quote, options),
  ]);
  const dates = [...(baseRates ?? quoteRates ?? new Map<string, number>()).keys()].sort();
  return dates.flatMap((date) => {
    const denominator = baseRates ? baseRates.get(date) : 1;
    const numerator = quoteRates ? quoteRates.get(date) : 1;
    return denominator === undefined || numerator === undefined ? [] : [{ date, base, quote, rate: numerator / denominator, source: 'ecb' }];
  });
}

interface FredResponse {
  count?: number;
  observations?: { date?: string; value?: string; realtime_start?: string; realtime_end?: string }[];
}

async function fetchFred(client: NodeHttpClient, apiKey: string, series: string, options: MacroSeriesOptions): Promise<MacroObservation[]> {
  const params = new URLSearchParams({ series_id: series, file_type: 'json', sort_order: 'asc', limit: String(FRED_LIMIT) });
  if (options.startDate) params.set('observation_start', options.startDate);
  if (options.endDate) params.set('observation_end', options.endDate);
  if (options.asOf) {
    params.set('realtime_start', options.asOf);
    params.set('realtime_end', options.asOf);
  }
  const rows: MacroObservation[] = [];
  for (let offset = 0; ; ) {
    params.set('offset', String(offset));
    const url = `${FRED_URL}?${params}`;
    const response = await client.getWithQueryCredential<FredResponse>(url, 'api_key', apiKey, { provider: 'fred', responseType: 'json' });
    const observations = response?.observations;
    if (!Array.isArray(observations) || typeof response.count !== 'number') throw new UpstreamError('Invalid FRED observations response', 'fred', url);
    for (const observation of observations) {
      const date = isoDate(observation.date);
      if (!date) throw new UpstreamError('FRED observation has an invalid date', 'fred', url);
      const vintageStart = isoDate(observation.realtime_start);
      const vintageEnd = isoDate(observation.realtime_end);
      if (options.asOf && (!vintageStart || !vintageEnd || options.asOf < vintageStart || options.asOf > vintageEnd)) continue;
      rows.push({ date, series, value: toNumberSafe(observation.value), vintageStart, vintageEnd, source: 'fred' });
    }
    offset += observations.length;
    if (offset >= response.count) return rows;
    if (observations.length === 0) throw new UpstreamError('FRED observation pagination is incomplete', 'fred', url);
  }
}

/** Official reference FX rates and opt-in FRED observations. */
export function createMacroAdapters(client: NodeHttpClient, fredApiKey?: string): SourceAdapter<unknown, unknown>[] {
  const fx: SourceAdapter<FxRatesOptions, FxRate[]> = {
    id: 'ecb:macro.fx', capability: 'macro.fx', provider: 'ecb', priority: 10,
    providedFields: new Set(['date', 'rate', 'base', 'quote']), supports: () => true,
    fetch: (options) => fetchFx(client, options),
  };
  if (!fredApiKey) return [fx] as SourceAdapter<unknown, unknown>[];
  const series: SourceAdapter<{ series: string; options: MacroSeriesOptions }, MacroObservation[]> = {
    id: 'fred:macro.series', capability: 'macro.series', provider: 'fred', priority: 10,
    providedFields: new Set(['date', 'value', 'vintageStart', 'vintageEnd']), supports: () => true,
    fetch: ({ series, options }) => fetchFred(client, fredApiKey, series, options),
  };
  return [fx, series] as SourceAdapter<unknown, unknown>[];
}
