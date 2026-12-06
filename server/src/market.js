const fs = require('fs');
const path = require('path');
const indicators = require('./indicators');

const API = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };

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
  if (!Array.isArray(candles) || candles.length < 10) throw Object.assign(new Error('有效 K 线不足 10 根'), { status: 502 });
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

function sliceWindow(candles, start, end, before, stepBars) {
  const a = candles.findIndex(c => c.date >= start);
  if (a < 0) throw Object.assign(new Error('时间窗口在数据中找不到'), { status: 400 });
  let b = -1;
  for (let i = a; i < candles.length; i++) {
    if (candles[i].date <= end) b = i;
    else break;
  }
  if (b < a) throw Object.assign(new Error('时间窗口内没有可用的交易日'), { status: 400 });
  const play = candles.slice(a, b + 1);
  const bars = normalizeStepBars(stepBars, play.length);
  if (bars.length < 1 || bars.length > 50) throw Object.assign(new Error('决策跳数必须在 1~50'), { status: 400 });
  const total = bars.reduce((x, y) => x + y, 0);
  if (total !== play.length) {
    throw Object.assign(new Error(`每跳 K 线根数之和应为 ${play.length}，当前 ${total}`), { status: 400 });
  }
  if (a < before) throw Object.assign(new Error(`历史背景不足 ${before} 根，请把 start 往后挪或减少 before`), { status: 400 });
  return { a, b, beforeN: before, play, history: candles.slice(a - before, a), stepBars: bars, totalBars: play.length };
}

// 前置展示根数不再写死：窗口总根数 - 每跳根数之和 = 前置展示根数
const MIN_BEFORE = 5;

function sliceWindowInside(candles, start, end, stepBars, historyBars) {
  const a = candles.findIndex(c => c.date >= start);
  if (a < 0) throw Object.assign(new Error('时间窗口在数据中找不到'), { status: 400 });
  let b = -1;
  for (let i = a; i < candles.length; i++) {
    if (candles[i].date <= end) b = i;
    else break;
  }
  if (b < a) throw Object.assign(new Error('时间窗口内没有可用的交易日'), { status: 400 });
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
    if (windowBars <= total) {
      throw Object.assign(new Error(`时间窗口只有 ${windowBars} 根 K 线，少于闯关区需要的 ${total} 根（每跳合计），请把日期范围拉长`), { status: 400 });
    }
    beforeN = windowBars - total;
  } else {
    const want = Number(historyBars) > 0 ? Math.floor(Number(historyBars)) : Math.round(windowBars * 0.6);
    beforeN = Math.min(Math.max(MIN_BEFORE, want), Math.max(MIN_BEFORE, windowBars - MIN_BEFORE));
    bars = defaultStepBars(windowBars - beforeN, 5);
  }
  const history = candles.slice(a, a + beforeN);
  const play = candles.slice(a + beforeN, b + 1);
  const total = bars.reduce((x, y) => x + y, 0);
  if (total !== play.length) {
    throw Object.assign(new Error(`每跳 K 线根数之和应为 ${play.length}（总 ${windowBars} 根 - 前置展示 ${beforeN} 根），当前 ${total}`), { status: 400 });
  }
  return { a, b, beforeN, windowBars, play, history, stepBars: bars, totalBars: play.length };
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

async function fetchRaw(code, start, end, before, inside) {
  const symbol = symbolOf(code);
  const extra = Math.round(before * 1.6) + 40;
  const beg = inside ? start : daysBefore(start, extra);
  const span = Math.max(1, Math.ceil((Date.parse(end) - Date.parse(start)) / 86400000) + 40);
  const count = inside ? Math.max(80, span) : before + 40;
  const url = `${API}?param=${symbol},day,${beg},${end},${count},`;
  const resp = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  if (!resp.ok) throw Object.assign(new Error(`行情接口 HTTP ${resp.status}`), { status: 502 });
  const data = await resp.json();
  const node = data?.data?.[symbol];
  const rows = node?.day;
  if (!rows || !rows.length) throw Object.assign(new Error(`行情接口无 day 数据: ${symbol}`), { status: 502 });
  const name = node?.qt?.[symbol]?.[1] || code;
  return { symbol, name, rows };
}

async function preview({ code, start, end, before = 20, frames = 5, stepBars, indicators: picked, dataDir, layout = 'legacy' }) {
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
  const indPack = indicators.computeFor(parsed.candles, pickedIds);
  const indStart = inside ? win.a : win.a - win.beforeN;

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
      source: 'web.ifzq.gtimg.cn 不复权日K',
      candles: parsed.candles
    }, null, 2) + '\n', 'utf8');
  }

  return {
    code: String(code),
    symbol: raw.symbol,
    stockName: raw.name,
    start,
    end,
    before: win.beforeN,
    layout: inside ? 'inside' : 'legacy',
    windowBars: win.windowBars || win.play.length,
    frames: win.stepBars.length,
    stepBars: win.stepBars,
    totalBars: win.totalBars,
    candles: parsed.candles,
    history: win.history,
    play: win.play,
    suggestedName: pattern.name,
    suggestedPattern: pattern.pattern,
    indicators: allIndicators,
    picked: pickedIds,
    pickedMeta: pickedIds.map(id => indicators.meta(id)).filter(Boolean),
    ind: indPack,
    indStart,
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

module.exports = { preview, buildLevel, sliceWindow, sliceWindowInside, parseRows, validate, guessPattern, symbolOf, defaultStepBars };
