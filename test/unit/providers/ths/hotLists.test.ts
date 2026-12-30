import { describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../mocks/server';
import { StockSDK } from '../../../../src/sdk';

const BASE = 'https://dq.10jqka.com.cn/fuyao/hot_list_data/out/hot_list/v1';
const STOCK = BASE + '/stock';
const PLATE = BASE + '/plate';

// 2026-12-29 同花顺实测节选。保留缺标签、缺关联 ETF 的记录，并打乱顺序。
const stock = {
  market: 33, code: '002212', rate: '1106155.0', rise_and_fall: 9.9785,
  name: '天融信', order: 1, tag: { concept_tag: ['电子身份证', '财税数字化'], popularity_tag: '4天4板' },
  analyse: '行业原因：\n1、据财闻12月29日援引报道称，工行、农行和建行拟将2027年网络安全支出提高约10%至15%。',
};
const withoutPopularity = {
  market: 33, code: '000158', rate: '496440.0', rise_and_fall: 1.4839,
  name: '常山北明', order: 11, tag: { concept_tag: ['华为昇腾', '华为盘古'] },
};
const concept = {
  code: '885459', name: '网络安全', rise_and_fall: 4.8595, order: 1, rate: '959002.0',
  hot_tag: '连续22天上榜', tag: '17家涨停', etf_product_id: '516510',
  etf_name: '云计算ETF', etf_rise_and_fall: 3.1019,
};
const industry = {
  code: '881155', name: '银行', rise_and_fall: 0.8505, order: 1, rate: '2090197.0',
  hot_tag: '连续997天上榜', etf_product_id: '512410',
  etf_name: '银行ETF', etf_rise_and_fall: 0.982,
};
const noTag = {
  code: '885982', name: '华为欧拉', rate: '37410.0', rise_and_fall: 4.371, order: 16,
  etf_product_id: '562930', etf_name: '软件ETF', etf_rise_and_fall: 1.5601,
};
const noEtf = {
  code: '885699', name: 'ST板块', order: 18, rate: '36680.5', rise_and_fall: 0.3087,
  hot_tag: '连续13天上榜',
};
const stockResponse = {
  status_code: 0, status_msg: 'success', data: { stock_list: [withoutPopularity, stock] },
};

function install() {
  const requests = vi.fn();
  server.use(
    http.get(STOCK, ({ request }) => {
      requests(new URL(request.url).search);
      return HttpResponse.json(stockResponse);
    }),
    http.get(PLATE, ({ request }) => {
      const { search, searchParams } = new URL(request.url);
      requests(search);
      const items = searchParams.get('type') === 'industry' ? [industry] : [noEtf, noTag, concept];
      return HttpResponse.json({ status_code: 0, status_msg: 'success', data: { plate_list: items } });
    })
  );
  return { sdk: new StockSDK(), requests };
}

describe('sentiment.hotStocks', () => {
  it('读取 A 股小时榜，使用上游排名，默认省略长文本', async () => {
    const { sdk, requests } = install();
    const result = await sdk.sentiment.hotStocks();
    expect(requests).toHaveBeenCalledExactlyOnceWith('?stock_type=a&type=hour&list_type=normal');
    expect(result).toEqual([
      {
        code: '002212', name: '天融信', rank: 1, hotValue: 1106155, changePercent: 9.9785,
        popularityTag: '4天4板', conceptTags: ['电子身份证', '财税数字化'], analysis: null, source: 'ths',
      },
      {
        code: '000158', name: '常山北明', rank: 11, hotValue: 496440, changePercent: 1.4839,
        popularityTag: null, conceptTags: ['华为昇腾', '华为盘古'], analysis: null, source: 'ths',
      },
    ]);
  });

  it('请求分页与分析选项共用榜单，返回数组不会污染缓存', async () => {
    const { sdk, requests } = install();
    const [brief, detailed] = await Promise.all([
      sdk.sentiment.hotStocks({ pageSize: 1 }),
      sdk.sentiment.hotStocks({ includeAnalysis: true }),
    ]);
    expect(brief).toHaveLength(1);
    expect(brief[0].analysis).toBeNull();
    expect(detailed[0].analysis).toBe(stock.analyse);
    expect(detailed[1].analysis).toBeNull();
    detailed[0].conceptTags.pop();
    detailed[0].name = 'changed';
    expect((await sdk.sentiment.hotStocks())[0]).toEqual(brief[0]);
    expect((await sdk.sentiment.hotStocks({ page: 2, pageSize: 1 }))[0].rank).toBe(11);
    expect(requests).toHaveBeenCalledTimes(1);
    sdk.clearCaches();
    await sdk.sentiment.hotStocks();
    expect(requests).toHaveBeenCalledTimes(2);
  });

  it('缺失标签和占位数据不伪造数值或丢弃整行', async () => {
    const { sdk } = install();
    server.use(http.get(STOCK, () => HttpResponse.json({
      ...stockResponse,
      data: { stock_list: [{ ...stock, rate: '--', rise_and_fall: null, tag: null }] },
    })));
    const [row] = await sdk.sentiment.hotStocks();
    expect(row).toMatchObject({ rank: 1, hotValue: null, changePercent: null, conceptTags: [], popularityTag: null });
  });

  it.each([
    [{ status_code: -1, status_msg: 'error' }, 'UPSTREAM_ERROR'],
    [{ ...stockResponse, data: { stock_list: [] } }, 'UPSTREAM_EMPTY'],
    [{ ...stockResponse, data: { stock_list: [stock, stock] } }, 'PARSE_ERROR'],
    [{ ...stockResponse, data: { stock_list: [stock, { ...withoutPopularity, order: 1 }] } }, 'PARSE_ERROR'],
    [{ ...stockResponse, data: { stock_list: [{ ...stock, order: 0 }] } }, 'PARSE_ERROR'],
    [{ ...stockResponse, data: { plate_list: [concept] } }, 'PARSE_ERROR'],
    [{ ...stockResponse, data: { stock_list: [null] } }, 'PARSE_ERROR'],
  ] as const)('不缓存热股榜异常（%#）', async (response, code) => {
    const { sdk } = install();
    server.use(http.get(STOCK, () => HttpResponse.json(response), { once: true }));
    await expect(sdk.sentiment.hotStocks()).rejects.toMatchObject({ code, provider: 'ths' });
    await expect(sdk.sentiment.hotStocks()).resolves.toHaveLength(2);
  });
});

describe('sentiment.hotBoards', () => {
  it('默认概念，按上游名次排列，缺 ETF 或热度标签不影响记录', async () => {
    const { sdk, requests } = install();
    const rows = await sdk.sentiment.hotBoards();
    expect(requests).toHaveBeenCalledExactlyOnceWith('?type=concept');
    expect(rows[0]).toEqual({
      rank: 1, type: 'concept', boardCode: '885459', boardName: '网络安全',
      changePercent: 4.8595, hotValue: 959002, hotTag: '连续22天上榜', source: 'ths',
      relatedEtfCode: '516510', relatedEtfName: '云计算ETF', relatedEtfChangePercent: 3.1019,
    });
    expect(rows[1]).toMatchObject({ rank: 16, hotTag: null });
    expect(rows[2]).toMatchObject({
      rank: 18, relatedEtfCode: null, relatedEtfName: null, relatedEtfChangePercent: null,
    });
  });

  it('概念、行业榜分开缓存，分页不重新编号，实例互不影响', async () => {
    const { sdk, requests } = install();
    const [plate] = await sdk.sentiment.hotBoards({ page: 2, pageSize: 1 });
    expect(plate.rank).toBe(16);
    plate.rank = 0;
    const [bank] = await sdk.sentiment.hotBoards({ type: 'industry' });
    expect(bank).toMatchObject({ type: 'industry', boardCode: '881155', boardName: '银行', hotValue: 2090197 });
    expect((await sdk.sentiment.hotBoards({ type: 'concept' }))[1].rank).toBe(16);
    expect(await sdk.sentiment.hotBoards({ page: 2 })).toEqual([]);
    expect(requests.mock.calls).toEqual([['?type=concept'], ['?type=industry']]);
    await new StockSDK().sentiment.hotBoards();
    expect(requests).toHaveBeenCalledTimes(3);
  });

  it('非法类型、分页和分析开关均不发请求', async () => {
    const { sdk, requests } = install();
    const results = [
      sdk.sentiment.hotBoards({ type: 'stock' as never }),
      sdk.sentiment.hotBoards({ page: Number.NaN }),
      sdk.sentiment.hotStocks({ pageSize: 0 }),
      sdk.sentiment.hotStocks({ includeAnalysis: 1 as never }),
    ];
    await Promise.all(results.map((result) => expect(result).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })));
    expect(requests).not.toHaveBeenCalled();
  });
});
