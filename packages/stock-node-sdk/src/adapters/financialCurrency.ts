import type { FinancialReportingMetadata } from '@stock-sdk/core/types';

const REPORTING_CURRENCY_LABELS: Readonly<Record<string, string>> = {
  人民币: 'CNY',
  人民幣: 'CNY',
  RMB: 'CNY',
  港元: 'HKD',
  港币: 'HKD',
  港幣: 'HKD',
  美元: 'USD',
  新台币: 'TWD',
  新台幣: 'TWD',
  台币: 'TWD',
  臺幣: 'TWD',
  英镑: 'GBP',
  英鎊: 'GBP',
  欧元: 'EUR',
  歐元: 'EUR',
  日元: 'JPY',
  日圆: 'JPY',
  日圓: 'JPY',
  韩元: 'KRW',
  韓元: 'KRW',
  新加坡元: 'SGD',
  瑞士法郎: 'CHF',
  丹麦克朗: 'DKK',
  加元: 'CAD',
  加拿大元: 'CAD',
  澳元: 'AUD',
  澳大利亚元: 'AUD',
};

/** Normalize a reporting currency label supplied by a financial statement source. */
export function reportingCurrency(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.trim().toUpperCase();
  return REPORTING_CURRENCY_LABELS[label] ?? (/^[A-Z]{3}$/.test(label) ? label : null);
}

/** Map a known reporting currency onto the legacy field when supported. */
export function reportingMetadata(reportingCurrency: string | null, tradingCurrency: string | null): FinancialReportingMetadata {
  const currency = reportingCurrency === 'CNY' || reportingCurrency === 'HKD' || reportingCurrency === 'USD'
    ? reportingCurrency
    : undefined;
  return { currency, reportingCurrency, tradingCurrency };
}
