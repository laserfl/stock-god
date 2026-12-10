const fs = require('fs');
const path = require('path');
const indicators = require('./indicators');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
  'Accept': 'application/json,text/plain,*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  'Referer': 'https://gu.qq.com/'
};

const API_TENCENT = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const API_TENCENT_PROXY = 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/newfqkline/get';
const API_EASTMONEY = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
const API_SINA = 'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData';

function marketPrefix(code) {
  return String(code).startsWith('6') || String(code).startsWith('5') || String(code).startsWith('9') ? 'sh' : 'sz';
}

function symbolOf(code) {
  return marketPrefix(code) + String(code);
}

function daysBefore(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function parseRows(rows, code, name) {
  const out = [];
  for (const r of rows) {
    if (!Array.isArray(r) || r.length < 6) continue;
    const candle = {
      date: String(r[0]),
      open: Number(r[1]),
      close: Number(r[2]),
      high: Number(r[3]),
      low: Number(r[4]),
      volume: Number(r[5])
    };
    if (!candle.date || !Number.isFinite(candle.open) || !Number.isFinite(candle.close) ||
        !Number.isFinite(candle.high) || !Number.isFinite(candle.low)) continue;
    out.push(candle);
  }
  return { code, name: name || code, candles: out };
}

function validate(candles) {
  if (!Array.isArray(candles) || candles.length < 2) throw Object.assign(new Error('这个区间没有取到足够的行情数据，请把日期范围拉长，或确认股票代码'), { status: 400 });
  let prev = null;
  for (const c of candles) {
    if (c.high < Math.max(c.open, c.close) || c.low > Math.min(c.open, c.close)) {
      throw Object.assign(new Error(`K 线高低价矛盾: ${c.date}`), { status: 502 });
    }
    if (prev && c.date <= prev) throw Object.assign(new Error(`K 线日期不递增: ${c.date}`), { status: 502 });
    prev = c.date;
  }
}

function defaultStepBars(totalBars, steps = 5) {
  const total = Math.max(1, Number(totalBars) || 1);
  const n = Math.min(Math.max(1, Number(steps) || 5), total);
  const base = Math.floor(total / n);
  const rem = total % n;
  return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
}

function normalizeStepBars(stepBars, totalBars) {
  if (typeof stepBars === 'string') {
    stepBars = stepBars.split(/[,，\s]+/).filter(Boolean).map(Number);
  }
  if (Array.isArray(stepBars) && stepBars.length) {
    return stepBars.map(n => Math.max(1, Math.floor(Number(n) || 1)));
  }
  // 兼容旧调用：传一个数字时，视为“几个决策帧”，每帧 1 根。
  if (Number.isInteger(stepBars) && stepBars > 0) {
    return Array.from({ length: stepBars }, () => 1);
  }
  return defaultStepBars(totalBars, 5);
}

// 开始日期落在所有 K 线之后：把实际取到的范围告诉用户，别只说“往前挪”。
// 停牌、退市、未上市在数据上都表现为“这一天之后没有K线”，提示词要说清楚。
function noTradeAfter(candles, start) {
  const first = candles[0] && candles[0].date;
  const last = candles[candles.length - 1] && candles[candles.length - 1].date;
  return Object.assign(new Error(
    `所选开始日期 ${start} 之后没有该股的交易数据：实际取到 ${first} ~ ${last}，最后一根是 ${last}。` +
    `该股在这段时间可能停牌、退市或尚未上市，请把开始日期调到 ${last} 之前`
  ), { status: 400, actualFirst: first, actualLast: last });
}

function sliceWindow(candles, start, end, before, stepBars) {
  const a = candles.findIndex(c => c.date >= start);
  if (a < 0) throw noTradeAfter(candles, start);
  let b = -1;
  for (let i = a; i < candles.length; i++) {
    if (candles[i].date <= end) b = i;
    else break;
  }
  if (b < a) throw Object.assign(new Error('所选日期区间内没有交易日（该股当时可能还没上市或长期停牌），请换日期或换股票'), { status: 400 });
  const play = candles.slice(a, b + 1);
  const bars = normalizeStepBars(stepBars, play.length);
  if (bars.length < 1 || bars.length > 50) throw Object.assign(new Error('决策跳数必须在 1~50'), { status: 400 });
  const total = bars.reduce((x, y) => x + y, 0);
  // 自适应：窗口内 K 线比闯关区多，就把多出的并进前置展示；只有不够闯关区才报错
  if (total > play.length) {
    throw Object.assign(new Error(`时间窗口只有 ${play.length} 根 K 线，少于闯关区需要的 ${total} 根（每跳合计），请把日期范围拉长`), { status: 400 });
  }
  const playStart = b + 1 - total;
  let beforeN = total < play.length ? play.length - total : Number(before) || 0;
  beforeN = Math.min(Math.max(0, beforeN), playStart);
  return {
    a: playStart, b, beforeN,
    play: candles.slice(playStart, b + 1),
    history: candles.slice(playStart - beforeN, playStart),
    stepBars: bars, totalBars: total
  };
}

// 前置展示根数不再写死：窗口总根数 - 每跳根数之和 = 前置展示根数
const MIN_BEFORE = 8;

function sliceWindowInside(candles, start, end, stepBars, historyBars) {
  const a = candles.findIndex(c => c.date >= start);
  if (a < 0) throw noTradeAfter(candles, start);
  let b = -1;
  for (let i = a; i < candles.length; i++) {
    if (candles[i].date <= end) b = i;
    else break;
  }
  if (b < a) throw Object.assign(new Error(`所选日期区间 ${start} ~ ${end} 内没有交易日（实际取到 ${candles[0] && candles[0].date} ~ ${candles[candles.length - 1] && candles[candles.length - 1].date}，该股当时可能停牌、退市或还没上市），请换日期或换股票`), { status: 400 });
  const windowBars = b - a + 1;
  const hasSteps = typeof stepBars === 'string'
    ? stepBars.trim().length > 0
    : (Array.isArray(stepBars) ? stepBars.length > 0 : (Number.isInteger(stepBars) && stepBars > 0));

  let bars;
  let beforeN;
  if (hasSteps) {
    bars = normalizeStepBars(stepBars, windowBars);
    if (bars.length < 1 || bars.length > 50) throw Object.assign(new Error('决策跳数必须在 1~50'), { status: 400 });
    const total = bars.reduce((x, y) => x + y, 0);
    // 自适应：前置展示根数 = 窗口总根数 − 每跳合计；只有窗口 K 线数不够闯关区才报错
    if (windowBars < total) {
      throw Object.assign(new Error(`时间窗口只有 ${windowBars} 根 K 线，少于闯关区需要的 ${total} 根（每跳合计），请把日期范围拉长`), { status: 400 });
    }
    beforeN = windowBars - total;
  } else {
    const want = Number(historyBars) > 0 ? Math.floor(Number(historyBars)) : Math.round(windowBars * 0.6);
    beforeN = Math.min(Math.max(MIN_BEFORE, want), Math.max(MIN_BEFORE, windowBars - MIN_BEFORE));
    bars = defaultStepBars(windowBars - beforeN, 5);
  }
  const total = bars.reduce((x, y) => x + y, 0);
  const playStart = b + 1 - total;
  // 窗口只够闯关区时向前借 MIN_BEFORE 根做背景，保证图表有上下文
  const wantBefore = Math.max(beforeN, MIN_BEFORE);
  const nBefore = Math.min(Math.max(0, wantBefore), playStart);
  return {
    a: playStart, b, beforeN: nBefore, windowBars,
    play: candles.slice(playStart, b + 1),
    history: candles.slice(playStart - nBefore, playStart),
    stepBars: bars, totalBars: total
  };
}

function guessPattern(seg) {
  if (!seg || seg.length < 2) return { name: '待定形态', pattern: '数据不足' };
  const up = seg.filter(c => c.close >= c.open).length;
  const dn = seg.length - up;
  const f = seg[0];
  const l = seg[seg.length - 1];
  const ret = (l.close - f.open) / f.open;
  const lows = seg.map(c => c.low);
  const highs = seg.map(c => c.high);
  const lowUp = lows[lows.length - 1] > lows[0];
  const highUp = highs[highs.length - 1] > highs[0];
  const maxAmp = Math.max(...seg.map(c => (c.high - c.low) / c.low));
  if (up === seg.length && lowUp && highUp) return { name: '步步登高', pattern: `${seg.length}连阳 · 上升通道` };
  if (up === seg.length) return { name: '红柱擎天', pattern: `${seg.length}连阳 · 多头强势` };
  if (dn === seg.length && !lowUp) return { name: '飞流直下', pattern: `${seg.length}连阴 · 空头排列` };
  if (dn === seg.length) return { name: '绿柱连绵', pattern: `${seg.length}连阴 · 弱势整理` };
  if (ret > 0.03 && lowUp) return { name: '阶梯上行', pattern: '低点抬高 · 趋势向上' };
  if (ret < -0.03) return { name: '高台跳水', pattern: '重心下移 · 破位下行' };
  if (maxAmp > 0.04) return { name: '宽幅震荡', pattern: '振幅放大 · 多空拉锯' };
  if (Math.abs(ret) < 0.01) return { name: '横盘蓄势', pattern: '窄幅整理 · 等待方向' };
  return { name: '震荡前行', pattern: '阴阳交错 · 方向未明' };
}

// 腾讯：日 K 带日期区间，最稳；部分云机房 IP 会被挡（返回 4xx/501）
async function fromTencent(symbol, beg, end, count) {
  const url = `${API_TENCENT}?param=${symbol},day,${beg},${end},${count},`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  const body = await resp.text();
  if (!resp.ok) throw upstream('腾讯行情', resp.status, body);
  const data = JSON.parse(body);
  const node = data && data.data && data.data[symbol];
  const rows = (node && (node.day || node.qfqday)) || [];
  if (!rows.length) throw upstream('腾讯行情', 200, body, '无 day 数据');
  return { symbol, name: (node.qt && node.qt[symbol] && node.qt[symbol][1]) || '' , rows };
}

// 腾讯备用域名：与主域名同一套数据（param 格式一致，返回 day 不复权），
// 主域名在抖音云被网关 501 时走这里
async function fromTencentProxy(symbol, beg, end, count) {
  const url = `${API_TENCENT_PROXY}?param=${symbol},day,${beg},${end},${count},`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  const body = await resp.text();
  if (!resp.ok) throw upstream('腾讯备用', resp.status, body);
  const data = JSON.parse(body);
  const node = data && data.data && data.data[symbol];
  const rows = (node && (node.day || node.qfqday)) || [];
  if (!rows.length) throw upstream('腾讯备用', 200, body, '无 day 数据');
  return { symbol, name: (node.qt && node.qt[symbol] && node.qt[symbol][1]) || '', rows };
}

// 东方财富：返回 klines 字符串，按 日期,开,收,高,低,量,...
async function fromEastmoney(symbol, beg, end) {
  const code = symbol.slice(2);
  const secid = (symbol.startsWith('sh') ? '1.' : '0.') + code;
  const b = beg.replace(/-/g, '');
  const e = end.replace(/-/g, '');
  const url = `${API_EASTMONEY}?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56&klt=101&fqt=0&beg=${b}&end=${e}`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  const body = await resp.text();
  if (!resp.ok) throw upstream('东方财富', resp.status, body);
  const data = JSON.parse(body);
  const klines = (data && data.data && data.data.klines) || [];
  if (!klines.length) throw upstream('东方财富', 200, body, '无 klines 数据');
  const rows = klines.map(s => {
    const p = String(s).split(',');
    return [p[0], p[1], p[2], p[3], p[4], p[5]];
  });
  return { symbol, name: (data.data && data.data.name) || '', rows };
}

// 新浪：按 datalen 取最近 N 根，再本地裁到窗口。
// 云端只有新浪能通，且该接口最大可回溯到个股上市首日（datalen 给 12000 够用），
// 所以 datalen 按「起点到今天的大致交易日数」动态算，既够早也不白拉。
async function fromSina(symbol, start, end) {
  const days = Math.max(1, Math.ceil((Date.now() - Date.parse(start)) / 86400000));
  const datalen = Math.min(12000, Math.max(800, Math.round(days * 0.72) + 400));
  const url = `${API_SINA}?symbol=${symbol}&scale=240&ma=no&datalen=${datalen}`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  const body = await resp.text();
  if (!resp.ok) throw upstream('新浪财经', resp.status, body);
  const arr = JSON.parse(body);
  if (!Array.isArray(arr) || !arr.length) throw upstream('新浪财经', 200, body, '无 K 线数据');
  const rows = arr
    .filter(r => r && r.day && r.day >= start && r.day <= end)
    .map(r => [r.day, r.open, r.close, r.high, r.low, r.volume]);
  if (!rows.length) throw upstream('新浪财经', 200, body, `该区间无数据（最早只回溯到 ${arr[0] && arr[0].day}）`);
  return { symbol, name: '', rows };
}

function upstream(label, status, body, extra) {
  const snippet = String(body || '').replace(/\s+/g, ' ').slice(0, 120);
  const msg = `${label} HTTP ${status}${extra ? ' · ' + extra : ''}${snippet ? ' · ' + snippet : ''}`;
  return Object.assign(new Error(msg), { status: 502, upstream: label });
}

// 依次尝试多个行情源，任意一个成功即可；全失败时把每家失败原因都带出来，方便判断是网络还是接口
async function fetchRaw(code, start, end, before, inside) {
  const symbol = symbolOf(code);
  const extra = Math.round(before * 1.6) + 40;
  // inside 关卡要留足指标预热：往前抓 320 个自然日（约 210 根），够 ATRP/ICHIMOKU 这类长回看
  const beg = inside ? daysBefore(start, 320) : daysBefore(start, extra);
  const span = Math.max(1, Math.ceil((Date.parse(end) - Date.parse(start)) / 86400000) + 40);
  const count = inside ? Math.max(330, span + 300) : before + 40;
  const attempts = [];
  const tryOne = async (label, run) => {
    const t0 = Date.now();
    try {
      const r = await run();
      if (!r.rows || !r.rows.length) throw new Error('返回空数据');
      attempts.push({ label, ok: true, ms: Date.now() - t0 });
      return r;
    } catch (e) {
      attempts.push({ label, ok: false, ms: Date.now() - t0, error: e.message });
      return null;
    }
  };
  let hit = await tryOne('腾讯行情', () => fromTencent(symbol, beg, end, count));
  if (!hit) hit = await tryOne('腾讯备用', () => fromTencentProxy(symbol, beg, end, count));
  if (!hit) hit = await tryOne('东方财富', () => fromEastmoney(symbol, beg, end));
  if (!hit) hit = await tryOne('新浪财经', () => fromSina(symbol, beg, end));
  if (!hit) {
    // 有源能连上、只是该区间没有数据（其余源可能网络不通），本质是该股当时还没上市/长期停牌
    const emptyRe = /返回空数据|无 day 数据|无 klines 数据|无 K 线数据|该区间无数据/;
    if (attempts.some(a => emptyRe.test(a.error))) {
      const m = attempts.map(a => String(a.error).match(/最早只回溯到 (\d{4}-\d{2}-\d{2})/)).find(Boolean);
      const tail = m ? `（该股数据最早只回溯到 ${m[1]}）` : '（该股当时可能还没上市或长期停牌）';
      throw Object.assign(new Error(`所选日期区间内没有交易日${tail}，请换日期或换股票`), { status: 400, attempts });
    }
    const detail = attempts.map(a => `${a.label}: ${a.error}`).join(' ； ');
    throw Object.assign(new Error(`所有行情源都失败（${detail}）`), { status: 502, attempts });
  }
  return { symbol: hit.symbol, name: hit.name || code, rows: hit.rows, attempts, source: (attempts.find(a => a.ok) || {}).label };
}

// 后台「测出口」：从服务器视角看哪家行情源能通、每家返回了什么
async function ping(code = '600519') {
  const symbol = symbolOf(code);
  const probes = [
    ['腾讯行情', () => fromTencent(symbol, '2024-01-02', '2024-01-31', 40)],
    ['腾讯备用', () => fromTencentProxy(symbol, '2024-01-02', '2024-01-31', 40)],
    ['东方财富', () => fromEastmoney(symbol, '2024-01-02', '2024-01-31')],
    ['新浪财经', () => fromSina(symbol, '2024-01-02', '2024-01-31')]
  ];
  const out = [];
  for (const [label, run] of probes) {
    const t0 = Date.now();
    try {
      const r = await run();
      out.push({ label, ok: true, ms: Date.now() - t0, rows: r.rows.length });
    } catch (e) {
      out.push({ label, ok: false, ms: Date.now() - t0, error: e.message });
    }
  }
  return { checkedAt: new Date().toISOString(), probes: out };
}

async function preview({ code, start, end, before = 20, frames = 5, stepBars, indicators: picked, dataDir, layout = 'legacy', lib }) {
  if (!/^\d{6}$/.test(String(code || ''))) throw Object.assign(new Error('股票代码必须是 6 位数字'), { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) throw Object.assign(new Error('日期格式必须是 YYYY-MM-DD'), { status: 400 });
  if (start > end) throw Object.assign(new Error('start 不能晚于 end'), { status: 400 });
  const inside = layout === 'inside';
  const beforeN = inside ? 20 : Number(before);
  if (!inside && (!Number.isInteger(beforeN) || beforeN < 10 || beforeN > 60)) throw Object.assign(new Error('before 必须在 10~60'), { status: 400 });

  let raw;
  try {
    raw = await fetchRaw(code, start, end, beforeN, inside);
  } catch (e) {
    if (e.status === 400) throw e;
    throw Object.assign(new Error(`抓取失败：${e.message}`), { status: 502 });
  }
  const parsed = parseRows(raw.rows, code, raw.name);
  validate(parsed.candles);
  const win = inside
    ? sliceWindowInside(parsed.candles, start, end, stepBars)
    : sliceWindow(parsed.candles, start, end, beforeN, stepBars);
  const allIndicators = indicators.computeAll(parsed.candles);
  const snap = indicators.snapshot(parsed.candles.slice(0, win.b + 1));
  const pattern = guessPattern(win.play);
  const pickedIds = (Array.isArray(picked) && picked.length ? picked : ['MACD', 'KDJ', 'BOLL', 'RSI', 'EXPMA'])
    .map(x => String(x || '').toUpperCase())
    .filter((id, i, arr) => indicators.meta(id) && arr.indexOf(id) === i)
    .slice(0, 5);
  // 可见区间起点（绝对下标）：history 第一根；指标要从这里往前就够预热
  const visStart = Math.max(0, win.a - win.beforeN);
  const need = indicators.warmupBars(pickedIds, lib);
  const cut = Math.max(0, visStart - need);
  const candlesOut = cut > 0 ? parsed.candles.slice(cut) : parsed.candles;
  const indPack = indicators.computeFor(candlesOut, pickedIds, lib);

  if (dataDir) {
    const dir = path.join(dataDir, 'market');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${raw.symbol}_${start}_${end}_b${win.beforeN}.json`);
    fs.writeFileSync(file, JSON.stringify({
      symbol: raw.symbol,
      name: raw.name,
      start,
      end,
      before: win.beforeN,
      layout: inside ? 'inside' : 'legacy',
      stepBars: win.stepBars,
      fetchedAt: new Date().toISOString(),
      source: `${raw.source || '行情源'} 不复权日K`,
      candles: candlesOut
    }, null, 2) + '\n', 'utf8');
  }

  // 实际数据范围：开始/结束只是请求区间，停牌股的实际最后一根可能远早于 end，
  // 不把这件事显式告诉后台，用户就会觉得“改了结束日期图却没变”是 bug
  const actualFirst = parsed.candles[0].date;
  const actualLast = parsed.candles[parsed.candles.length - 1].date;
  const tailGap = end > actualLast ? { end, lastDate: actualLast } : null;

  return {
    code: String(code),
    symbol: raw.symbol,
    stockName: raw.name,
    source: raw.source || '',
    attempts: raw.attempts || [],
    start,
    end,
    actualFirst,
    actualLast,
    tailGap,
    before: win.beforeN,
    layout: inside ? 'inside' : 'legacy',
    windowBars: win.windowBars || win.play.length,
    frames: win.stepBars.length,
    stepBars: win.stepBars,
    totalBars: win.totalBars,
    candles: candlesOut,
    history: win.history,
    play: win.play,
    suggestedName: pattern.name,
    suggestedPattern: pattern.pattern,
    indicators: allIndicators,
    picked: pickedIds,
    pickedMeta: pickedIds.map(id => indicators.meta(id, lib && lib[id] && lib[id].params)).filter(Boolean),
    ind: indPack,
    indStart: visStart - cut,
    warmupNeed: need,
    warmupActual: Math.min(visStart, need),
    snapshot: snap
  };
}

function buildLevel({ id, name, pattern, note, preview, before, hints = 1, layout = 'inside', indicators: selectedIndicators }) {
  const bars = preview.stepBars || defaultStepBars((preview.play || []).length || preview.frames || 5, preview.frames || 5);
  return {
    id,
    name: String(name || preview.suggestedName).slice(0, 20),
    pattern: String(pattern || preview.suggestedPattern).slice(0, 40),
    note: String(note || '').slice(0, 200),
    start: preview.start,
    end: preview.end,
    before: Number(before || preview.before),
    layout,
    hints: Math.max(0, Math.floor(Number(hints === undefined ? 1 : hints) || 0)),
    frames: bars.length,
    stepBars: bars,
    indicators: selectedIndicators || ['MACD', 'KDJ', 'BOLL', 'RSI', 'EXPMA'],
    source: { code: preview.code, name: preview.stockName, market: preview.symbol.slice(0, 2) === 'sh' ? '沪市' : '深市' },
    candles: preview.candles
  };
}

module.exports = { preview, ping, buildLevel, sliceWindow, sliceWindowInside, parseRows, validate, guessPattern, symbolOf, defaultStepBars, fetchRaw, daysBefore };
