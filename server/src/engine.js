const { randomId, round, clamp, nowIso, weekKey } = require('./util');

function avgPrice(c) {
  return (c.high + c.low + c.close) / 3;
}

function publicCandle(c) {
  return {
    date: c.date,
    open: round(c.open, 2),
    close: round(c.close, 2),
    high: round(c.high, 2),
    low: round(c.low, 2),
    volume: c.volume
  };
}

function sliceLevel(level) {
  const candles = level.candles;
  const a = candles.findIndex(c => c.date >= level.start);
  const b = candles.findIndex(c => c.date >= level.end);
  if (a < 0 || b < a) throw new Error('关卡 start/end 找不到对应 K 线');
  const frames = Number(level.frames || 5);
  const play = candles.slice(a, b + 1);
  if (play.length !== frames) throw new Error(`关卡 ${level.id} 决策窗口应为 ${frames} 帧，实际 ${play.length}`);
  const before = Number(level.before || 20);
  if (a < before) throw new Error(`关卡 ${level.id} 历史背景不足 ${before} 根`);
  return {
    history: candles.slice(a - before, a),
    play,
    before,
    frames
  };
}

function portfolio(state) {
  const current = state.play[state.frameIndex];
  const price = current ? avgPrice(current) : 0;
  const equity = state.cash + state.shares * price;
  return {
    cash: round(state.cash, 2),
    shares: round(state.shares, 6),
    cost: state.cost ? round(state.cost, 2) : 0,
    price: round(price, 2),
    equity: round(equity, 2),
    returnPct: round((equity - 100), 2)
  };
}

function createRun(level, openid) {
  const { history, play, before, frames } = sliceLevel(level);
  return {
    id: randomId(9),
    openid,
    levelId: level.id,
    status: 'playing',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    history,
    play,
    frameIndex: 0,
    cash: 100,
    shares: 0,
    cost: 0,
    steps: [],
    forcedClose: null
  };
}

function startPayload(run, level) {
  return {
    runId: run.id,
    level: {
      id: level.id,
      name: level.name,
      pattern: level.pattern,
      note: level.note,
      frames: run.play.length,
      before: run.history.length
    },
    totalFrames: run.play.length,
    frame: 1,
    history: run.history.map(publicCandle),
    candle: publicCandle(run.play[0]),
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

  const current = run.play[run.frameIndex];
  const price = avgPrice(current);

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
      frame: run.frameIndex + 1,
      date: current.date,
      action: 'sell',
      price: round(price, 2),
      pnlPct: round(pnlPct, 2),
      equity: round(run.cash, 2)
    });
    run.shares = 0;
    run.cost = 0;
    run.frameIndex += 1;
    run.updatedAt = nowIso();
    return { done: run.frameIndex >= run.play.length };
  }

  run.steps.push({
    frame: run.frameIndex + 1,
    date: current.date,
    action,
    price: round(price, 2),
    pnlPct: null,
    equity: round(run.cash + run.shares * price, 2)
  });
  run.frameIndex += 1;
  run.updatedAt = nowIso();
  return { done: run.frameIndex >= run.play.length };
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

  const returnPct = round(run.cash - 100, 2);
  let maxReturnPct = 0;
  for (let i = 0; i < run.play.length; i++) {
    for (let j = i + 1; j < run.play.length; j++) {
      const a = avgPrice(run.play[i]);
      const b = avgPrice(run.play[j]);
      maxReturnPct = Math.max(maxReturnPct, (b - a) / a * 100);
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
    steps: run.steps,
    forcedClose,
    week: weekKey(new Date()),
    createdAt: nowIso()
  };
}

function resultPayload(result, level, run) {
  return {
    resultId: result.id,
    levelId: result.levelId,
    levelName: level.name,
    pattern: level.pattern,
    returnPct: result.returnPct,
    maxReturnPct: result.maxReturnPct,
    stars: result.stars,
    steps: result.steps,
    forcedClose: result.forcedClose,
    equity: round(run.cash, 2),
    play: run.play.map(publicCandle),
    week: result.week
  };
}

module.exports = {
  avgPrice, publicCandle, sliceLevel, portfolio, createRun, startPayload,
  applyAction, calculateResult, resultPayload
};
