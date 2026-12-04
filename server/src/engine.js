const { randomId, round, clamp, nowIso, weekKey } = require('./util');
const indicators = require('./indicators');

const indCache = new WeakMap();

// 用整段关卡行情（含关卡前的真实历史）算指标，再把每根 K 线对应那一行挂到 candle.ind 上，
// 客户端直接展示即可，不会因为“只看到 20 根”而让 MACD / BOLL 前段失真。
function indicatorMap(level) {
  if (!level || !Array.isArray(level.candles)) return null;
  const hit = indCache.get(level);
  if (hit) return hit;
  const all = indicators.computeAll(level.candles);
  const map = new Map();
  level.candles.forEach((c, i) => {
    map.set(c.date, {
      ma5: all.ma5[i], ma10: all.ma10[i], ma20: all.ma20[i],
      ema12: all.ema12[i], ema26: all.ema26[i],
      macd: { dif: all.macd.dif[i], dea: all.macd.dea[i], hist: all.macd.hist[i] },
      kdj: { k: all.kdj.k[i], d: all.kdj.d[i], j: all.kdj.j[i] },
      rsi14: all.rsi14[i],
      boll: { mid: all.boll.mid[i], up: all.boll.up[i], low: all.boll.low[i] },
      volMa5: all.volMa5[i], volMa10: all.volMa10[i]
    });
  });
  indCache.set(level, map);
  return map;
}

function avgPrice(c) {
  return (c.high + c.low + c.close) / 3;
}

function publicCandle(c, level) {
  const map = level ? indicatorMap(level) : null;
  const out = {
    date: c.date,
    open: round(c.open, 2),
    close: round(c.close, 2),
    high: round(c.high, 2),
    low: round(c.low, 2),
    volume: c.volume
  };
  if (map) out.ind = map.get(c.date) || null;
  return out;
}

function normalizeStepBars(level, totalBars) {
  if (Array.isArray(level.stepBars) && level.stepBars.length) {
    return level.stepBars.map(n => Math.max(1, Math.floor(Number(n) || 1)));
  }
  const frames = Math.max(1, Number(level.frames || 5));
  return new Array(frames).fill(1);
}

function stepStarts(stepBars) {
  const out = [];
  let at = 0;
  for (const n of stepBars) {
    out.push(at);
    at += n;
  }
  return out;
}

function sliceLevel(level) {
  const candles = level.candles;
  const a = candles.findIndex(c => c.date >= level.start);
  if (a < 0) throw new Error('关卡 start 找不到对应 K 线');
  let b = -1;
  for (let i = a; i < candles.length; i++) {
    if (candles[i].date <= level.end) b = i;
    else break;
  }
  if (b < a) throw new Error('关卡 end 找不到对应 K 线');
  const end = b - a + 1;
  let history;
  let play;
  let before;
  if (level.layout === 'inside') {
    const inside = Math.max(1, Math.floor(Number(level.before || 20)));
    if (inside >= end) throw new Error(`关卡 ${level.id} 默认展示根数不能超过时间窗口`);
    history = candles.slice(a, a + inside);
    play = candles.slice(a + inside, b + 1);
    before = inside;
  } else {
    play = candles.slice(a, b + 1);
    before = Number(level.before || 20);
    if (a < before) throw new Error(`关卡 ${level.id} 历史背景不足 ${before} 根`);
    history = candles.slice(a - before, a);
  }
  const stepBars = normalizeStepBars(level, play.length);
  if (stepBars.length < 1 || stepBars.length > 50) throw new Error(`关卡 ${level.id} 决策跳数必须在 1~50`);
  const total = stepBars.reduce((x, y) => x + y, 0);
  if (total !== play.length) {
    throw new Error(`关卡 ${level.id} 每跳 K 线根数之和应为 ${play.length}，当前 ${total}`);
  }
  // 指标预热：取可见区间之前的一段真实 K 线，只用于客户端计算 MA20/BOLL/MACD 等预热值，
  // 不参与展示、不进入收益计算，避免“第 1 根 K 线看不到均线/布林带”。
  const histStart = level.layout === 'inside' ? a : a - before;
  const warmup = candles.slice(Math.max(0, histStart - 80), histStart);
  return {
    history,
    play,
    warmup,
    before,
    stepBars,
    stepStarts: stepStarts(stepBars),
    totalBars: play.length
  };
}

function groupOf(run) {
  const start = run.stepStarts[run.stepIndex];
  if (start === undefined) return null;
  const count = run.stepBars[run.stepIndex];
  return run.play.slice(start, start + count);
}

function groupPrice(group) {
  return group && group.length ? avgPrice(group[group.length - 1]) : 0;
}

// 初始本金 10000，跨关卡连续累加；BASE_CASH 是长线账户的起点。
const BASE_CASH = 10000;

function portfolio(state) {
  const group = groupOf(state);
  const price = group ? groupPrice(group) : 0;
  const equity = state.cash + state.shares * price;
  const startCash = Number(state.startCash) > 0 ? Number(state.startCash) : BASE_CASH;
  return {
    cash: round(state.cash, 2),
    shares: round(state.shares, 6),
    cost: state.cost ? round(state.cost, 2) : 0,
    price: round(price, 2),
    equity: round(equity, 2),
    startCash: round(startCash, 2),
    pnl: round(equity - startCash, 2),
    returnPct: round((equity - startCash) / startCash * 100, 2),
    totalPct: round((equity - BASE_CASH) / BASE_CASH * 100, 2)
  };
}

function createRun(level, openid, startCash) {
  const { history, play, warmup, before, stepBars, stepStarts, totalBars } = sliceLevel(level);
  const cash = Number(startCash) > 0 ? Number(startCash) : BASE_CASH;
  return {
    id: randomId(9),
    openid,
    levelId: level.id,
    status: 'playing',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    history,
    play,
    warmup,
    before,
    stepBars,
    stepStarts,
    totalBars,
    stepIndex: 0,
    hints: Math.max(0, Math.floor(Number(level.hints === undefined ? 1 : level.hints) || 0)),
    unlocked: [],
    startCash: cash,
    cash,
    shares: 0,
    cost: 0,
    steps: [],
    forcedClose: null
  };
}

function startPayload(run, level) {
  const group = groupOf(run) || [];
  return {
    runId: run.id,
    level: {
      id: level.id,
      name: level.name,
      pattern: level.pattern,
      note: level.note,
      story: level.story || '',
      frames: run.stepBars.length,
      before: run.history.length,
      stepBars: run.stepBars,
      totalBars: run.totalBars,
      indicators: level.indicators || []
    },
    totalFrames: run.stepBars.length,
    totalBars: run.totalBars,
    frame: 1,
    stepBars: run.stepBars,
    hints: run.hints,
    unlocked: run.unlocked,
    history: run.history.map(c => publicCandle(c, level)),
    warmup: (run.warmup || []).map(c => publicCandle(c, level)),
    group: group.map(c => publicCandle(c, level)),
    candle: group.length ? publicCandle(group[0], level) : null,
    portfolio: portfolio(run),
    steps: []
  };
}

function stepError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function applyAction(run, action) {
  if (run.status === 'finished') throw stepError('FINISHED', '本局已结束');
  if (!['buy', 'sell', 'skip'].includes(action)) throw stepError('BAD_ACTION', 'action 必须是 buy/sell/skip');

  const group = groupOf(run);
  if (!group || !group.length) throw stepError('NO_STEP', '当前决策跳不存在');
  const current = group[group.length - 1];
  const price = groupPrice(group);
  run.prev = {
    stepIndex: run.stepIndex,
    cash: run.cash,
    shares: run.shares,
    cost: run.cost,
    steps: run.steps.slice(),
    forcedClose: run.forcedClose,
    status: run.status
  };

  if (action === 'buy') {
    if (run.shares > 0) throw stepError('ALREADY_HOLDING', '当前已持股，不能再买');
    run.shares = run.cash / price;
    run.cost = price;
    run.cash = 0;
  } else if (action === 'sell') {
    if (run.shares <= 0) throw stepError('NO_POSITION', '当前空仓，不能卖出');
    const pnlPct = (price - run.cost) / run.cost * 100;
    run.cash = run.shares * price;
    run.steps.push({
      step: run.stepIndex + 1,
      frame: run.stepIndex + 1,
      startDate: group[0].date,
      endDate: current.date,
      bars: group.length,
      action: 'sell',
      price: round(price, 2),
      pnlPct: round(pnlPct, 2),
      equity: round(run.cash, 2)
    });
    run.shares = 0;
    run.cost = 0;
    run.stepIndex += 1;
    run.updatedAt = nowIso();
    return { done: run.stepIndex >= run.stepBars.length };
  }

  run.steps.push({
    step: run.stepIndex + 1,
    frame: run.stepIndex + 1,
    startDate: group[0].date,
    endDate: current.date,
    bars: group.length,
    action,
    price: round(price, 2),
    pnlPct: null,
    equity: round(run.cash + run.shares * price, 2)
  });
  run.stepIndex += 1;
  run.updatedAt = nowIso();
  return { done: run.stepIndex >= run.stepBars.length };
}

function calculateResult(run) {
  let forcedClose = null;
  if (run.shares > 0) {
    const last = run.play[run.play.length - 1];
    const price = avgPrice(last);
    run.cash = run.shares * price;
    forcedClose = { date: last.date, price: round(price, 2) };
    run.shares = 0;
    run.cost = 0;
  }

  const startCash = Number(run.startCash) > 0 ? Number(run.startCash) : BASE_CASH;
  const returnPct = round((run.cash - startCash) / startCash * 100, 2);
  const ends = run.stepStarts.map((start, i) => {
    const group = run.play.slice(start, start + run.stepBars[i]);
    return avgPrice(group[group.length - 1]);
  });
  let maxReturnPct = 0;
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length; j++) {
      maxReturnPct = Math.max(maxReturnPct, (ends[j] - ends[i]) / ends[i] * 100);
    }
  }
  maxReturnPct = round(maxReturnPct, 2);

  let stars = 0;
  if (returnPct > 0 && maxReturnPct > 0) {
    stars = clamp(Math.round(returnPct / maxReturnPct * 5), 1, 5);
  }

  return {
    id: randomId(9),
    openid: run.openid,
    levelId: run.levelId,
    returnPct,
    maxReturnPct,
    stars,
    startCash: round(startCash, 2),
    equity: round(run.cash, 2),
    pnl: round(run.cash - startCash, 2),
    totalPct: round((run.cash - BASE_CASH) / BASE_CASH * 100, 2),
    steps: run.steps,
    forcedClose,
    week: weekKey(new Date()),
    createdAt: nowIso()
  };
}

// 中途退出：按当前这一跳的收盘价结算，算作本关已完成（首次也算通关）
function abandon(run) {
  const group = groupOf(run);
  const last = group && group.length ? group[group.length - 1] : null;
  const playedBars = run.stepIndex > 0
    ? run.stepStarts[run.stepIndex - 1] + run.stepBars[run.stepIndex - 1]
    : 0;
  let early = null;
  if (last) {
    const price = avgPrice(last);
    if (run.shares > 0) {
      run.cash = run.shares * price;
      run.shares = 0;
      run.cost = 0;
    }
    early = { date: last.date, price: round(price, 2), early: true };
  }
  run.stepIndex = run.stepBars.length;
  run.updatedAt = nowIso();
  const result = calculateResult(run);
  if (early) result.forcedClose = early;
  result.earlyExit = true;
  return { result, playedBars };
}

function resultPayload(result, level, run) {
  return {
    resultId: result.id,
    levelId: result.levelId,
    levelName: level.name,
    pattern: level.pattern,
    story: level.story || '',
    returnPct: result.returnPct,
    maxReturnPct: result.maxReturnPct,
    stars: result.stars,
    steps: result.steps,
    forcedClose: result.forcedClose,
    startCash: result.startCash,
    pnl: result.pnl,
    equity: round(run.cash, 2),
    totalPct: result.totalPct,
    play: run.play.map(c => publicCandle(c, level)),
    stepBars: run.stepBars,
    week: result.week
  };
}

module.exports = {
  BASE_CASH,
  avgPrice, publicCandle, sliceLevel, portfolio, createRun, startPayload,
  applyAction, calculateResult, resultPayload, groupOf, abandon
};
