import { expect, it } from 'vitest';
import StockSDK from '../../../../src';

it('东财 F10 批量查询沪深北个股板块，精准概念与精准标记一致', async () => {
  const sdk = new StockSDK();
  const codes = ['sz000001', '600519', '300750.SZ', '920953.BJ', '000333', '688981'];
  const boards = await sdk.board.byStock(codes);
  const concepts = await sdk.board.concept.byStock(codes);
  expect(new Set(boards.map(b => b.code))).toEqual(new Set(['000001', '600519', '300750', '920953', '000333', '688981']));
  expect(boards.some(b => b.type === 'industry')).toBe(true);
  expect(concepts.length).toBeGreaterThan(0);
  expect(concepts.some(c => c.reason)).toBe(true);
  expect(concepts.map(c => [c.code, c.conceptCode])).toEqual(
    boards.filter(b => b.isPrecise).map(b => [b.code, b.boardCode])
  );
});
