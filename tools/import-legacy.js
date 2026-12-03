#!/usr/bin/env node
/**
 * 把交接来的旧关卡（tools/legacy-levels.js）转成服务端关卡库。
 * 只导入有真实 K 线、能切出 5 帧决策窗口的关卡；不做任何补数据。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(__dirname, 'legacy-levels.js');
const OUT = path.join(ROOT, 'server', 'data', 'levels.json');

const legacy = require(SRC);

function fail(msg) {
  console.error('[FAIL] ' + msg);
  process.exit(1);
}

function toLevel(raw, idx) {
  if (!Array.isArray(raw.candles) || raw.candles.length < 10) fail(`关卡 ${idx + 1} 缺少 candles`);
  const a = raw.candles.findIndex(c => c.date >= raw.start);
  const b = raw.candles.findIndex(c => c.date >= raw.end);
  if (a < 0 || b < a) fail(`关卡 ${idx + 1} 的 start/end 找不到对应 K 线`);
  const play = raw.candles.slice(a, b + 1);
  if (play.length !== 5) fail(`关卡 ${idx + 1} 决策窗口应为 5 帧，实际 ${play.length}`);
  const before = Number(raw.before || 20);
  if (a < before) fail(`关卡 ${idx + 1} 历史背景不足 ${before} 根`);

  for (const c of raw.candles) {
    for (const k of ['open', 'close', 'high', 'low']) {
      if (!Number.isFinite(c[k]) || c[k] <= 0) fail(`关卡 ${idx + 1} ${c.date} 的 ${k} 非法`);
    }
    if (c.high < Math.max(c.open, c.close) || c.low > Math.min(c.open, c.close)) {
      fail(`关卡 ${idx + 1} ${c.date} 高低价与开收价矛盾`);
    }
  }

  return {
    id: `L${String(idx + 1).padStart(3, '0')}`,
    name: raw.name || `形态 ${idx + 1}`,
    pattern: raw.pattern || '',
    note: raw.note || '',
    start: raw.start,
    end: raw.end,
    before,
    frames: 5,
    // 仅管理端可见，玩家端接口会剥离
    source: { code: raw.code || '', market: raw.market || '' },
    candles: raw.candles.map(c => ({
      date: c.date,
      open: c.open,
      close: c.close,
      high: c.high,
      low: c.low,
      volume: c.volume
    }))
  };
}

const levels = legacy.map(toLevel);
fs.writeFileSync(OUT, JSON.stringify(levels, null, 2) + '\n', 'utf8');

console.log(`[OK] 导入 ${levels.length} 关 -> ${OUT}`);
for (const lv of levels) {
  console.log(`  ${lv.id} ${lv.name} | ${lv.start}~${lv.end} | 背景 ${lv.before} + 决策 ${lv.frames} | K线 ${lv.candles.length}`);
}
