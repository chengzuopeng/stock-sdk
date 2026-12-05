import { getClientScopedCache, UpstreamEmptyError, UpstreamError } from '@stock-sdk/core/core';
import type { SourceAdapter } from '@stock-sdk/core/router';
import { normalizeSymbol } from '@stock-sdk/core/symbols';
import type {
  BalanceSheet, CashFlowStatement, FinancialFiling, FinancialFlowQueryOptions, FinancialReportingMetadata, IncomeStatement,
} from '@stock-sdk/core/types';
import { isoDate } from '../dateRange';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { resolveSecCompany } from './secCompany';
import { reportingMetadata } from './financialCurrency';

const COMPANY_FACTS_URL = 'https://data.sec.gov/api/xbrl/companyfacts';
const STATEMENT_FORM = /^(?:10-[KQ]|20-F|40-F)(?:\/A)?$/;
const CURRENCY_UNIT = /^[A-Z]{3}$/;

type FieldTags = Readonly<Record<string, readonly string[]>>;
const INCOME_TAGS = {
  totalRevenue: ['Revenue', 'Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'],
  operatingCost: ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfSales'],
  sellingExpense: ['SellingAndMarketingExpense', 'DistributionCosts'],
  adminExpense: ['GeneralAndAdministrativeExpense', 'AdministrativeExpense'],
  financeExpense: ['InterestExpense', 'FinanceCosts'],
  operatingProfit: ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'],
  totalProfit: ['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest', 'ProfitLossBeforeTax'],
  incomeTax: ['IncomeTaxExpenseBenefit', 'IncomeTaxExpenseContinuingOperations'],
  netProfit: ['NetIncomeLoss', 'ProfitLossAttributableToOwnersOfParent'],
} satisfies FieldTags;
const BALANCE_TAGS = {
  totalAssets: ['Assets'],
  monetaryFunds: ['CashAndCashEquivalentsAtCarryingValue', 'CashAndCashEquivalents'],
  accountsReceivable: ['AccountsReceivableNetCurrent', 'TradeAndOtherCurrentReceivables'],
  inventory: ['InventoryNet', 'Inventories'],
  fixedAssets: ['PropertyPlantAndEquipmentNet', 'PropertyPlantAndEquipment'],
  totalLiabilities: ['Liabilities'],
  accountsPayable: ['AccountsPayableCurrent', 'TradeAndOtherCurrentPayables'],
  totalEquity: ['StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'StockholdersEquity', 'Equity'],
  currentAssets: ['AssetsCurrent', 'CurrentAssets'],
  currentLiabilities: ['LiabilitiesCurrent', 'CurrentLiabilities'],
} satisfies FieldTags;
const CASHFLOW_TAGS = {
  operatingCashFlow: ['NetCashProvidedByUsedInOperatingActivities', 'CashFlowsFromUsedInOperatingActivities'],
  investingCashFlow: ['NetCashProvidedByUsedInInvestingActivities', 'CashFlowsFromUsedInInvestingActivities'],
  financingCashFlow: ['NetCashProvidedByUsedInFinancingActivities', 'CashFlowsFromUsedInFinancingActivities'],
  netCashIncrease: ['CashAndCashEquivalentsPeriodIncreaseDecrease', 'IncreaseDecreaseInCashAndCashEquivalents'],
} satisfies FieldTags;

interface SecFact {
  start?: string;
  end?: string;
  val?: number;
  filed?: string;
  accn?: string;
  form?: string;
}

type FactIndex = Record<string, Record<string, { units?: Record<string, SecFact[]> }>>;
interface CompanyFacts {
  cik?: number;
  entityName?: string;
  facts?: FactIndex;
}

interface FactContext {
  end: string;
  filing: FinancialFiling;
  values: Map<string, { value: number; priority: number }>;
}

type StatementInput = { symbol: string; options: FinancialFlowQueryOptions };

function classifyPeriod(start: string | null, end: string): FinancialFiling['period'] | undefined {
  if (!start) return 'instant';
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
  if (days >= 330 && days <= 390) return 'annual';
  if (days >= 70 && days <= 110) return 'quarterly';
  if (days > 110 && days < 330) return 'ytd';
  return undefined;
}

function selectContexts(facts: FactIndex, fields: FieldTags, anchors: readonly string[], options: FinancialFlowQueryOptions, instant: boolean): FactContext[] {
  const groups = new Map<string, FactContext>();
  for (const [field, tags] of Object.entries(fields)) {
    for (const [priority, tag] of tags.entries()) {
      for (const taxonomy of ['us-gaap', 'ifrs-full']) {
        const units = facts[taxonomy]?.[tag]?.units ?? {};
        for (const [unit, entries] of Object.entries(units)) {
          if (!CURRENCY_UNIT.test(unit) || !Array.isArray(entries)) continue;
          for (const entry of entries) {
            const end = isoDate(entry.end);
            const filedAt = isoDate(entry.filed);
            const periodStart = isoDate(entry.start);
            const { accn, form, val } = entry;
            if (!end || !filedAt || end > filedAt || (options.asOf && filedAt > options.asOf) ||
                (entry.start && !periodStart) || !accn || !form || !STATEMENT_FORM.test(form) ||
                typeof val !== 'number' || !Number.isFinite(val)) continue;
            const period = classifyPeriod(periodStart, end);
            if (!period || instant !== (period === 'instant') || (options.period && options.period !== period)) continue;
            const key = `${end}:${periodStart ?? ''}:${unit}:${accn}`;
            let group = groups.get(key);
            if (!group) {
              group = { end, filing: { accessionNumber: accn, filedAt, form, periodStart, period, unit }, values: new Map() };
              groups.set(key, group);
            }
            const current = group.values.get(field);
            if (!current || priority < current.priority) group.values.set(field, { value: val, priority });
          }
        }
      }
    }
  }

  const byPeriodEnd = new Map<string, FactContext>();
  const spanRank = { instant: 0, annual: 3, ytd: 2, quarterly: 1 };
  for (const group of groups.values()) {
    if (!anchors.some((field) => group.values.has(field))) continue;
    const current = byPeriodEnd.get(group.end);
    if (!current) {
      byPeriodEnd.set(group.end, group);
      continue;
    }
    const next = group.filing;
    const prev = current.filing;
    // Keep a single accession and unit per record. Prefer cumulative values by default.
    const order = (options.period ? 0 : spanRank[next.period] - spanRank[prev.period]) ||
      next.filedAt.localeCompare(prev.filedAt) ||
      Number(next.form.endsWith('/A')) - Number(prev.form.endsWith('/A')) ||
      (next.unit === prev.unit ? next.accessionNumber.localeCompare(prev.accessionNumber) : 0) ||
      group.values.size - current.values.size;
    if (order > 0) byPeriodEnd.set(group.end, group);
  }
  const page = options.page ?? 1;
  const pageSize = options.pageSize ?? 20;
  return [...byPeriodEnd.values()].sort((a, b) => b.end.localeCompare(a.end)).slice((page - 1) * pageSize, page * pageSize);
}

interface StatementBase extends FinancialReportingMetadata {
  code: string;
  name: string;
  reportDate: string;
  noticeDate: string;
  filing: FinancialFiling;
  source: 'sec';
}

type ReadValue = (field: string) => number | null;

function mapIncome(base: StatementBase, read: ReadValue): IncomeStatement {
  return {
    ...base, totalRevenue: read('totalRevenue'), revenueYoy: null, totalOperatingCost: null,
    operatingCost: read('operatingCost'), sellingExpense: read('sellingExpense'), adminExpense: read('adminExpense'),
    financeExpense: read('financeExpense'), operatingProfit: read('operatingProfit'), totalProfit: read('totalProfit'),
    incomeTax: read('incomeTax'), netProfit: read('netProfit'), netProfitYoy: null, deductedNetProfit: null,
  };
}

function mapBalance(base: StatementBase, read: ReadValue): BalanceSheet {
  const totalAssets = read('totalAssets');
  const totalLiabilities = read('totalLiabilities');
  const currentAssets = read('currentAssets');
  const currentLiabilities = read('currentLiabilities');
  return {
    ...base, totalAssets, totalAssetsYoy: null, monetaryFunds: read('monetaryFunds'), accountsReceivable: read('accountsReceivable'),
    inventory: read('inventory'), fixedAssets: read('fixedAssets'), totalLiabilities, accountsPayable: read('accountsPayable'),
    totalEquity: read('totalEquity'),
    debtToAssetRatio: totalAssets && totalLiabilities !== null ? totalLiabilities / totalAssets * 100 : null,
    currentRatio: currentLiabilities && currentAssets !== null ? currentAssets / currentLiabilities : null,
  };
}

function mapCashflow(base: StatementBase, read: ReadValue): CashFlowStatement {
  return {
    ...base, operatingCashFlow: read('operatingCashFlow'), operatingCashFlowYoy: null, cashFromSales: null,
    investingCashFlow: read('investingCashFlow'), financingCashFlow: read('financingCashFlow'), netCashIncrease: read('netCashIncrease'),
  };
}

function statementAdapter<T>(
  client: NodeHttpClient,
  kind: 'income' | 'balance' | 'cashflow',
  fields: FieldTags,
  anchors: readonly string[],
  map: (base: StatementBase, read: ReadValue) => T
): SourceAdapter<StatementInput, T[]> {
  const capability = `financial.${kind}`;
  return {
    id: `sec:${capability}`, capability, provider: 'sec', priority: 30,
    providedFields: new Set(['filing', 'reportDate', 'noticeDate', 'reportingCurrency', ...Object.keys(fields)]),
    supports: ({ symbol }) => {
      try { return normalizeSymbol(symbol).market === 'US'; } catch { return false; }
    },
    async fetch({ symbol, options }, { signal }) {
      const ns = normalizeSymbol(symbol);
      if (ns.market !== 'US') throw new UpstreamError('SEC financial statements cover US symbols', 'sec');
      const company = await resolveSecCompany(client, ns.code, signal);
      const url = `${COMPANY_FACTS_URL}/CIK${company.cik10}.json`;
      const cache = getClientScopedCache<CompanyFacts>(client, 'sec:company-facts', { defaultTTL: 60 * 60_000, maxSize: 16 });
      const data = await cache.getOrFetch(company.cik10, async () => {
        const response = await client.get<CompanyFacts>(url, { provider: 'sec', responseType: 'json', hostFallback: false });
        if (!response?.facts || String(response.cik) !== company.cikNum) throw new UpstreamError('Invalid SEC Company Facts response', 'sec', url);
        return response;
      }, undefined, signal);
      const rows = selectContexts(data.facts ?? {}, fields, anchors, options, kind === 'balance');
      if (rows.length === 0 && !options.asOf && !options.period && (options.page ?? 1) === 1) {
        throw new UpstreamEmptyError('SEC Company Facts has no matching statements', 'sec', url);
      }
      return rows.map(({ end, filing, values }) => map({
        code: ns.code, name: data.entityName ?? company.title, reportDate: end, noticeDate: filing.filedAt,
        filing, source: 'sec', ...reportingMetadata(filing.unit, 'USD'),
      }, (field) => values.get(field)?.value ?? null));
    },
  };
}

/** SEC Company Facts fallbacks for filing-date-aware statements. */
export function createSecFinancialAdapters(client: NodeHttpClient): SourceAdapter<unknown, unknown>[] {
  return [
    statementAdapter(client, 'income', INCOME_TAGS, ['totalRevenue', 'netProfit'], mapIncome),
    statementAdapter(client, 'balance', BALANCE_TAGS, ['totalAssets'], mapBalance),
    statementAdapter(client, 'cashflow', CASHFLOW_TAGS, ['operatingCashFlow', 'investingCashFlow', 'financingCashFlow'], mapCashflow),
  ] as SourceAdapter<unknown, unknown>[];
}
