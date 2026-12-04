const assert = require('assert');
const path = require('path');
const fs = require('fs');
const indicators = require('../src/indicators');
const market = require('../src/market');
const engine = require('../src/engine');

const levels = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'levels.json'), 'utf8'));
const level = levels[0];

// 1. 指标长度与收盘价对齐
const all = indicators.computeAll(level.candles);
for (const key of ['ma5', 'ma10', 'ma20', 'rsi14', 'atr14', 'volMa5']) {
  assert.strictEqual(all[key].length, level.candles.length, `${key} 长度`);
}
assert.deepStrictEqual(all.macd.dif.length, level.candles.length);
assert.deepStrictEqual(all.macd.dea.length, level.candles.length);
assert.deepStrictEqual(all.kdj.k.length, level.candles.length);
assert.deepStrictEqual(all.boll.mid.length, level.candles.length);

// 2. 最后窗口能取到完整历史指标（MA20 不应为 null）
const win = engine.sliceLevel(level);
assert.strictEqual(win.play.length, 5);
const snap = indicators.snapshot(win.history.concat(win.play));
assert.strictEqual(snap.date, level.end);
assert(snap.ma20 > 0, 'MA20 应基于完整历史计算');

// 3. 腾讯行解析：日期/开/收/高/低/量
const parsed = market.parseRows([
  ['2020-01-06', '100', '101', '102', '99', '1000'],
  ['2020-01-07', '101', '102', '103', '100', '1200']
], '600519', '测试标的');
assert.strictEqual(parsed.candles[0].close, 101);
assert.strictEqual(parsed.candles[0].high, 102);
assert.strictEqual(parsed.candles[0].volume, 1000);

// 4. 非法高低价必须拒绝
const bad = Array.from({ length: 10 }, (_, i) => ({
  date: '2020-01-' + String(i + 6).padStart(2, '0'),
  open: 100, close: 101, high: 102, low: 99, volume: 1
}));
bad[2].high = 100; // high 低于 close
assert.throws(() => market.validate(bad), /高低价矛盾/);

// 5. 构建关卡结构
const built = market.buildLevel({
  id: 'L999', name: '测试关卡', pattern: '测试形态',
  preview: {
    start: level.start, end: level.end, before: level.before, frames: 5,
    stepBars: [1, 1, 1, 1, 1], totalBars: 5,
    candles: level.candles, code: '600519', stockName: '贵州茅台', symbol: 'sh600519'
  }
});
assert.strictEqual(built.id, 'L999');
assert.strictEqual(built.frames, 5);
assert.strictEqual(built.candles.length, level.candles.length);
assert.strictEqual(built.source.name, '贵州茅台');

// 6. 新窗口：时间范围是总 K 线，默认展示 20 根后才是决策区
const insideWin = market.sliceWindowInside(
  level.candles,
  level.candles[10].date,
  level.candles[34].date,
  [1, 1, 1, 1, 1],
  20
);
assert.strictEqual(insideWin.windowBars, 25);
assert.strictEqual(insideWin.history.length, 20);
assert.strictEqual(insideWin.play.length, 5);
assert.strictEqual(insideWin.totalBars, 5);

const insideLevel = {
  ...level,
  layout: 'inside',
  start: level.candles[10].date,
  end: level.candles[34].date,
  before: 20,
  stepBars: [1, 1, 1, 1, 1],
  frames: 5
};
const insideSlice = engine.sliceLevel(insideLevel);
assert.strictEqual(insideSlice.history.length, 20);
assert.strictEqual(insideSlice.play.length, 5);

console.log('[PASS] stock-god market/indicator tests');
