const assert = require('node:assert');
const engine = require('../src/engine');

function candle(i, close) {
  return {
    date: '2024-01-' + String(i + 1).padStart(2, '0'),
    open: close, close, high: close + 1, low: close - 1, volume: 1000
  };
}

const candles = Array.from({ length: 20 }, (_, i) => candle(i, 100 + i));
const level = {
  id: 'L900',
  name: '多根步组测试',
  pattern: '测试',
  start: candles[10].date,
  end: candles[15].date,
  before: 10,
  stepBars: [2, 1, 3],
  indicators: ['MA', 'VOL'],
  candles
};

const run = engine.createRun(level, 'tester');
assert.strictEqual(run.stepBars.length, 3);
assert.strictEqual(run.totalBars, 6);
assert.strictEqual(engine.startPayload(run, level).group.length, 2);
assert.strictEqual(engine.startPayload(run, level).totalFrames, 3);

let r = engine.applyAction(run, 'buy');
assert.strictEqual(r.done, false);
assert.strictEqual(engine.groupOf(run).length, 1);
r = engine.applyAction(run, 'sell');
assert.strictEqual(r.done, false);
assert.strictEqual(engine.groupOf(run).length, 3);
r = engine.applyAction(run, 'skip');
assert.strictEqual(r.done, true);

const result = engine.calculateResult(run);
assert.strictEqual(result.steps.length, 3);
assert.strictEqual(result.steps[0].bars, 2);
assert.strictEqual(result.steps[0].endDate, candles[11].date);
assert.strictEqual(result.steps[1].bars, 1);
assert.strictEqual(result.steps[2].bars, 3);
assert.ok(result.maxReturnPct > 0);

console.log('[PASS] stock-god variable stepBars tests');
