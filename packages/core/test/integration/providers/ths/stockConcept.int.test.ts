import { expect, it } from 'vitest';
import StockSDK from '../../../../src';

it('同花顺个股概念 GBK 页面支持批量调用和完整理由', async () => {
  const sdk = new StockSDK();
  const codes = ['000001', '600519', '300750'];
  const concepts = await sdk.board.concept.byStock(codes, { conceptSource: 'ths' });
  expect(new Set(concepts.map(c => c.code))).toEqual(new Set(codes));
  expect(concepts.every(c => c.source === 'ths' && c.name && !c.name.includes('\ufffd'))).toBe(true);
  expect(concepts.some(c => c.conceptCode && c.reason)).toBe(true);
});
