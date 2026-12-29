import { describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../mocks/server';
import { clearClientScopedCaches, RequestClient } from '../../../../src/core';
import { BoardService } from '../../../../src/sdk/boardService';
import { fetchStockBoardDetails } from '../../../../src/providers/eastmoney/stockBoard';

const URL_F10 = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';
// 2026-12-29 实测 RPT_F10_CORETHEME_BOARDTYPE 响应节选，保留接口实际使用的字段。
const pingAn = { SECUCODE: '000001.SZ', SECURITY_CODE: '000001', SECURITY_NAME_ABBR: '平安银行' };
const moutai = { SECUCODE: '600519.SH', SECURITY_CODE: '600519', SECURITY_NAME_ABBR: '贵州茅台' };
const bank = {
  ...pingAn, BOARD_CODE: '1283', NEW_BOARD_CODE: 'BK1283', BOARD_NAME: '银行', BOARD_RANK: 1,
  IS_PRECISE: null, BOARD_TYPE: '行业', SELECTED_BOARD_REASON: null,
};
const region = {
  ...pingAn, BOARD_CODE: '153', NEW_BOARD_CODE: 'BK0153', BOARD_NAME: '广东板块', BOARD_RANK: 4,
  IS_PRECISE: '0', BOARD_TYPE: '板块', SELECTED_BOARD_REASON: null,
};
const risk = {
  ...pingAn, BOARD_CODE: '1705', NEW_BOARD_CODE: 'BK1705', BOARD_NAME: '风险提示', BOARD_RANK: 7,
  IS_PRECISE: null, BOARD_TYPE: null, SELECTED_BOARD_REASON: null,
};
const blockchain = {
  ...pingAn, BOARD_CODE: '830', NEW_BOARD_CODE: 'BK0830', BOARD_NAME: '区块链', BOARD_RANK: 29,
  IS_PRECISE: '1', BOARD_TYPE: null, SELECTED_BOARD_REASON: 'SAS 区块链平台、区块链投票表决入选网信办区块链信息服务备案',
};
const wine = {
  ...moutai, BOARD_CODE: '477', NEW_BOARD_CODE: 'BK0477', BOARD_NAME: '酿酒概念', BOARD_RANK: 31,
  IS_PRECISE: '0', BOARD_TYPE: null, SELECTED_BOARD_REASON: '2025年半年报显示，公司主要业务是茅台酒及系列酒的生产与销售。',
};
const west = {
  ...moutai, BOARD_CODE: '590', NEW_BOARD_CODE: 'BK0590', BOARD_NAME: '西部大开发', BOARD_RANK: 37,
  IS_PRECISE: '1', BOARD_TYPE: null, SELECTED_BOARD_REASON: '注册地址是贵州省仁怀市茅台镇。',
};
const guozi = {
  SECUCODE: '920953.BJ', SECURITY_CODE: '920953', SECURITY_NAME_ABBR: '国子软件', BOARD_NAME: '计算机',
  NEW_BOARD_CODE: 'BK1207', BOARD_CODE: '1207', BOARD_RANK: 1,
  IS_PRECISE: null, BOARD_TYPE: '行业', SELECTED_BOARD_REASON: null,
};

function page(data: Record<string, unknown>[], pages = 1, count = data.length) {
  return HttpResponse.json({ code: 0, success: true, result: { data, pages, count } });
}

function setup(handler: (query: URLSearchParams) => Response) {
  const client = new RequestClient({ retry: { maxRetries: 0 } });
  const requests: URLSearchParams[] = [];
  server.use(http.get(URL_F10, ({ request }) => {
    const query = new URL(request.url).searchParams;
    requests.push(query);
    return handler(query);
  }));
  return { client, board: new BoardService(client), requests };
}

describe('board.byStock / board.concept.byStock — 东财 F10', () => {
  it('规范化沪深北代码、批查去重，按入参分组并保留原始字段', async () => {
    const { board, requests } = setup(() => page([bank, guozi, region, risk, blockchain, wine, west]));
    const rows = await board.getStockBoards(['600519', 'sz000001', '920953.BJ', '000001.SZ']);
    expect(rows.map((r) => r.boardName)).toEqual([
      '酿酒概念', '西部大开发', '银行', '广东板块', '风险提示', '区块链', '计算机',
    ]);
    expect(rows[2]).toEqual({
      code: '000001', name: '平安银行', boardCode: 'BK1283', boardName: '银行',
      type: 'industry', rawType: '行业', rank: 1, isPrecise: null, source: 'eastmoney',
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].get('filter')).toBe('(SECUCODE in ("600519.SH","000001.SZ","920953.BJ"))');
    expect(requests[0].get('reportName')).toBe('RPT_F10_CORETHEME_BOARDTYPE');
    expect(requests[0].get('columns')).toContain('SELECTED_BOARD_REASON');
  });

  it.each([
    ['industry', '银行'], ['region', '广东板块'], ['other', '风险提示'], ['concept', '区块链'],
  ] as const)('筛选 %s，空分类不默认归入概念', async (type, name) => {
    const { board } = setup(() => page([bank, region, risk, blockchain]));
    const rows = await board.getStockBoards(['000001'], { type });
    expect(rows.map(r => r.boardName)).toEqual([name]);
  });

  it('NEW_BOARD_CODE 缺失时补全短代码，缺失排名和理由为 null', async () => {
    const { board } = setup(() => page([{ ...blockchain, NEW_BOARD_CODE: null, BOARD_RANK: null, SELECTED_BOARD_REASON: null }]));
    expect(await board.getStockConcepts(['000001'])).toEqual([{
      code: '000001', conceptCode: 'BK0830', name: '区块链', rank: null,
      reason: null, isPrecise: true, source: 'eastmoney',
    }]);
  });

  it('用精准标记而非理由筛选，并发跨方法按股共享请求，返回副本', async () => {
    const { board, requests } = setup(() => page([bank, blockchain, wine, west]));
    const [boards, concepts] = await Promise.all([
      board.getStockBoards(['000001', '600519']),
      board.getStockConcepts(['sh600519']),
    ]);
    expect(concepts).toEqual([{
      code: '600519', conceptCode: 'BK0590', name: '西部大开发', rank: 37,
      isPrecise: true, reason: west.SELECTED_BOARD_REASON, source: 'eastmoney',
    }]);
    boards[1].boardName = 'changed';
    concepts[0].name = 'changed';
    const again = await board.getStockConcepts(['600519', '000001']);
    expect(again.map(r => r.name)).toEqual(['西部大开发', '区块链']);
    expect(requests).toHaveLength(1);
  });

  it('顺序批查仅补充未缓存代码，清空缓存触发重新查询', async () => {
    const { board, requests, client } = setup(q => page(q.get('filter')?.includes('600519') ? [west] : [bank]));
    await board.getStockBoards(['000001']);
    await board.getStockConcepts(['000001', '600519']);
    expect(requests[1].get('filter')).toBe('(SECUCODE="600519.SH")');
    clearClientScopedCaches(client);
    await board.getStockBoards(['000001']);
    expect(requests).toHaveLength(3);
  });

  it('不同实例缓存隔离，30 分钟到期', async () => {
    const { board, requests } = setup(() => page([bank]));
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    try {
      await board.getStockBoards(['000001']);
      await new BoardService(new RequestClient()).getStockBoards(['000001']);
      clock.mockReturnValue(Date.now() + 30 * 60_000 + 1);
      await board.getStockBoards(['000001']);
      expect(requests).toHaveLength(3);
    } finally {
      clock.mockRestore();
    }
  });

  it('批量结果缺行时，仅对缺失代码补查', async () => {
    const { board, requests } = setup(q => page(q.get('filter') === '(SECUCODE="600519.SH")' ? [west] : [bank]));
    const rows = await board.getStockBoards(['000001', '600519']);
    expect(rows.map(r => r.code)).toEqual(['000001', '600519']);
    expect(requests).toHaveLength(2);
  });

  it('上游拒绝批量过滤条件时退回逐股查询', async () => {
    const { board, requests } = setup(q => {
      const filter = q.get('filter') ?? '';
      if (filter.includes(' in ')) return HttpResponse.json({ success: false, code: 9501, result: null });
      return page(filter.includes('600519') ? [west] : [bank]);
    });
    expect(await board.getStockBoards(['000001', '600519'])).toHaveLength(2);
    expect(requests).toHaveLength(3);
  });

  it('请求限流时不拆成单股重试，失败不能写入缓存', async () => {
    let first = true;
    const { board, requests } = setup(() => {
      if (!first) return page([bank, west]);
      first = false;
      return new HttpResponse(null, { status: 429 });
    });
    await expect(board.getStockBoards(['000001', '600519'])).rejects.toMatchObject({ status: 429 });
    expect(requests).toHaveLength(1);
    expect(await board.getStockBoards(['000001', '600519'])).toHaveLength(2);
    expect(requests).toHaveLength(2);
  });

  it('多页聚合，不完整的结果不上缓存也不降级', async () => {
    let complete = false;
    const { board, requests } = setup(q => q.get('pageNumber') === '1'
      ? page([bank, region], 2, 3)
      : page(complete ? [west] : [], 2, 3)
    );
    await expect(board.getStockBoards(['000001', '600519'])).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
    expect(requests).toHaveLength(2);
    complete = true;
    expect(await board.getStockBoards(['000001', '600519'])).toHaveLength(3);
    expect(requests).toHaveLength(4);
  });

  it('上游重复返回同一页时即使条数碰巧相等，也不能标为完整结果', async () => {
    const { board } = setup(() => page([bank], 2, 2));
    await expect(board.getStockBoards(['000001'])).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  });

  it('单股 HTTP 200 业务码 9201 返回空集', async () => {
    const { board } = setup(() => HttpResponse.json({ code: 9201, success: false, result: null }));
    expect(await board.getStockBoards(['000000'])).toEqual([]);
  });

  it.each([{ ...bank, SECUCODE: '600519.SH' }, { ...bank, BOARD_NAME: null }])('拒绝错误股票或结构异常', async (row) => {
    const { board } = setup(() => page([row]));
    await expect(board.getStockBoards(['000001'])).rejects.toMatchObject({ code: 'PARSE_ERROR' });
  });

  it('空数组不请求，非法枚举或错误标的在发请求前报错', async () => {
    const { board, client, requests } = setup(() => page([bank]));
    expect(await board.getStockBoards([])).toEqual([]);
    expect(await board.getStockConcepts([])).toEqual([]);
    await expect(board.getStockBoards(['000001'], { type: 'bad' as never })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(board.getStockConcepts(['000001'], { conceptSource: 'bad' as never })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(board.getStockBoards(['000001', 'sh000001'])).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(fetchStockBoardDetails(client, ['x'])).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(requests).toHaveLength(0);
  });
});
