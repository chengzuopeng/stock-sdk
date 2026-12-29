import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../mocks/server';
import { RequestClient } from '../../../../src/core';
import { BoardService } from '../../../../src/sdk/boardService';
import { fetchThsStockConcepts } from '../../../../src/providers/ths/stockConcept';

// 2026-12-29 同花顺 F10 概念页节选。主表的 clid 与附表的 cid 含义不同。
const primary = `<table class="gnContent"><thead><tr><th>序号</th></tr></thead><tbody>
  <tr><td>1</td><td class="gnName" clid="886072">高股息精选</td>
    <td><a class="gnltg" code="603897">长城科技</a></td>
    <td class="wider"><div class="summaryCon"><div class="tdContent">&nbsp;平安银行最近3年的股息率分别为：7.66%，5.20%，5.</div>
      <span cid="309124" class="retractCon">展开&nbsp;</span></div></td></tr>
  <tr class="extend_content"><td style="padding:0;" colspan="4"><div class="scrollbar-macosx none">
    <div class="bg_trigon_box"></div>&nbsp; 平安银行最近3年的股息率分别为：7.66%，5.20%，5.22%</div>
  </td></tr>
</tbody></table>`;
const secondary = `<table class="gnContent"><tbody>
  <tr><td>1</td><td class="gnStockList" tag="其他概念-磷酸铁锂" cid="301207">磷酸铁锂</td>
    <td class="wider"><div class="summaryCon"><div>&nbsp;公司磷酸铁锂电池产品能量密度处于行业领先水平。</div></div></td></tr>
  <tr class="extend_content"><td style="padding:0;" colspan="3"></td></tr>
</tbody></table>`;

function htmlResponse(html: string): Response {
  // 标题保留真实 GBK 字节，其余中文转为 HTML 数字实体，避免引入转码依赖。
  const bytes = html.replace(/高股息精选/g, '\xb8\xdf\xb9\xc9\xcf\xa2\xbe\xab\xd1\xa1')
    .replace(/[^\x00-\xff]/gu, ch => `&#${ch.codePointAt(0)};`);
  return new HttpResponse(Uint8Array.from(Buffer.from(bytes, 'latin1')), {
    headers: { 'Content-Type': 'text/html' },
  });
}

function mockThs(response: (code: string) => Response) {
  const calls: string[] = [];
  server.use(http.get('https://basic.10jqka.com.cn/:code/concept.html', ({ params }) => {
    const code = String(params.code);
    calls.push(code);
    return response(code);
  }));
  return { board: new BoardService(new RequestClient()), calls };
}

const options = { conceptSource: 'ths' } as const;

describe('board.concept.byStock — 同花顺', () => {
  it('GBK 全文优先于截断摘要，附表缺少 clid 保留 null，空展开行回读摘要', async () => {
    const { board } = mockThs(() => htmlResponse(primary + secondary));
    const items = await board.getStockConcepts(['000001'], options);
    expect(items).toEqual([
      {
        code: '000001', conceptCode: '886072', name: '高股息精选',
        reason: '平安银行最近3年的股息率分别为：7.66%，5.20%，5.22%', rank: null, isPrecise: null, source: 'ths',
      },
      {
        code: '000001', conceptCode: null, name: '磷酸铁锂',
        reason: '公司磷酸铁锂电池产品能量密度处于行业领先水平。', rank: null, isPrecise: null, source: 'ths',
      },
    ]);
  });

  it('清理实体并忽略无关表格', async () => {
    const { board } = mockThs(() => htmlResponse(
      primary.replace('gnContent', 'unrelated') + secondary.replace('公司', 'A&amp;B&#x20;公司')
    ));
    const rows = await board.getStockConcepts(['300750'], options);
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toContain('A&B 公司');
  });

  it('逐股合并在途请求，保留分组顺序并隔离返回对象', async () => {
    const { board, calls } = mockThs(code => htmlResponse(code === '000001' ? primary : secondary));
    const [rows, same] = await Promise.all([
      board.getStockConcepts(['300750', '000001', 'sz300750'], options),
      board.getStockConcepts(['sz000001'], options),
    ]);
    expect(rows.map(r => r.code)).toEqual(['300750', '000001']);
    same[0].name = 'changed';
    expect((await board.getStockConcepts(['000001'], options))[0].name).toBe('高股息精选');
    expect(calls.sort()).toEqual(['000001', '300750']);
  });

  it('多标的 HTML 请求并发不超过 2', async () => {
    let count = 0;
    let peak = 0;
    server.use(http.get('https://basic.10jqka.com.cn/:code/concept.html', async () => {
      peak = Math.max(peak, ++count);
      await new Promise(resolve => setTimeout(resolve, 10));
      count--;
      return htmlResponse(primary);
    }));
    const board = new BoardService(new RequestClient());
    const result = await board.getStockConcepts(['000001', '300750', '600519'], options);
    expect(result).toHaveLength(3);
    expect(peak).toBe(2);
  });

  it.each([
    '<html>login</html>',
    primary.replace('extend_content', 'unknown'),
    primary.replace('gnName', 'changed'),
    secondary.replace('<tbody>', ''),
  ])('页面异常不缓存，不能返回静默空列表', async (html) => {
    let valid = false;
    const { board } = mockThs(() => htmlResponse(valid ? primary : html));
    await expect(board.getStockConcepts(['000001'], options)).rejects.toMatchObject({
      code: 'PARSE_ERROR', provider: 'ths',
    });
    valid = true;
    expect(await board.getStockConcepts(['000001'], options)).toHaveLength(1);
  });

  it('非六位代码不能传入页面 URL', async () => {
    await expect(fetchThsStockConcepts(new RequestClient(), 'x')).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });
});
