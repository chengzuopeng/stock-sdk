import {
  type RequestClient,
  SdkError,
  UpstreamEmptyError,
  UpstreamError,
  toFiniteNumberOrNull,
} from '../../core';

const POPULARITY_URL = 'https://emappdata.eastmoney.com/stockrank/getAllCurrentList';

/** 只缓存东财的市场标识和名次，报价在分页后单独获取。 */
export interface PopularityRank {
  symbol: string;
  rank: number;
}

interface RankResponse {
  code?: number | string;
  message?: string;
  data?: Array<{ sc?: string; rk?: number | string }> | null;
}

/** 获取东方财富 A 股人气榜前 100 名，按原始 rk 排序。 */
export async function fetchPopularity(client: RequestClient): Promise<PopularityRank[]> {
  const response = await client.post<RankResponse>(
    POPULARITY_URL,
    {
      appId: 'appId01',
      globalId: '786e4c21-70dc-435a-93bb-38',
      marketType: '',
      pageNo: 1,
      pageSize: 100,
    },
    { provider: 'eastmoney', responseType: 'json' }
  );
  const invalid = () => new SdkError({
    code: 'PARSE_ERROR', message: '东方财富人气榜结构或排名异常',
    provider: 'eastmoney', url: POPULARITY_URL,
  });
  if (response?.code == null) throw invalid();
  if (response.code !== 0 && response.code !== '0') {
    throw new UpstreamError(response.message || '东方财富人气榜查询失败', 'eastmoney', POPULARITY_URL);
  }
  if (!Array.isArray(response.data)) throw invalid();
  if (!response.data.length) {
    throw new UpstreamEmptyError('东方财富人气榜为空', 'eastmoney', POPULARITY_URL);
  }

  const symbols = new Set<string>();
  const ranks = new Set<number>();
  const rows = response.data.map((row) => {
    const symbol = typeof row?.sc === 'string' ? row.sc.toLowerCase() : '';
    const rank = typeof row?.rk === 'number' || typeof row?.rk === 'string'
      ? toFiniteNumberOrNull(row.rk) : null;
    if (
      !/^(sh|sz|bj)\d{6}$/.test(symbol) || symbols.has(symbol) ||
      rank === null || !Number.isInteger(rank) || rank < 1 || ranks.has(rank)
    ) throw invalid();
    symbols.add(symbol);
    ranks.add(rank);
    return { symbol, rank };
  });
  return rows.sort((a, b) => a.rank - b.rank);
}
