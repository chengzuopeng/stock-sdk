import { expect, it } from 'vitest';
import { RequestClient } from '../../../../src/core';
import { getTencentHistoryKline } from '../../../../src/providers/tencent/kline';

it('腾讯 A 股前复权在跨除权的重叠区间内一致', async () => {
  const client = new RequestClient({ timeout: 15_000, retry: { maxRetries: 1 } });
  const early = await getTencentHistoryKline(client, '600519', {
    startDate: '2023-12-01', endDate: '2023-12-29', adjust: 'qfq',
  });
  const across = await getTencentHistoryKline(client, '600519', {
    startDate: '2023-12-01', endDate: '2024-12-31', adjust: 'qfq',
  });
  expect(early.length).toBeGreaterThan(10);
  expect(across.length).toBeGreaterThan(early.length);
  expect(across.filter((bar) => bar.date <= '2023-12-29').map(({ date, close }) => ({ date, close })))
    .toEqual(early.map(({ date, close }) => ({ date, close })));
}, 60_000);
