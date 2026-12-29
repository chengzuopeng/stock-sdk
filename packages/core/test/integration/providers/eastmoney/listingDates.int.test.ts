import { describe, expect, it } from 'vitest';
import { StockSDK } from '../../../../src';

describe('东财 A 股上市日期实测', () => {
  it('单股查询可覆盖 2010 年之前上市的证券', async () => {
    const sdk = new StockSDK();
    await expect(sdk.reference.listingDates({ symbol: 'sz000001' })).resolves.toMatchObject([
      { code: '000001', exchange: 'SZSE', listDate: '1991-04-03', source: 'eastmoney' },
    ]);
  }, 30_000);

  it('未匹配上市信息的股票仍在当前名录中，顺序和代码完整', async () => {
    const sdk = new StockSDK();
    const [codes, records] = await Promise.all([sdk.codes.cn({ simple: true }), sdk.reference.listingDates()]);
    expect(records.map((item) => item.code)).toEqual(codes);
    expect(records.filter((item) => item.listDate).length).toBeGreaterThan(codes.length * 0.9);
    expect(records.find((item) => item.code === '600519')).toMatchObject({
      exchange: 'SSE', listDate: '2001-08-27', source: 'eastmoney',
    });
  }, 45_000);
});
