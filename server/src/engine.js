const { randomId, round, clamp, nowIso, weekKey } = require('./util');
const indicators = require('./indicators');

const indCache = new WeakMap();
let IND_LIB = null;
let IND_GEN = 0;

// 指标库参数由后台配置，改完立刻对所有关卡生效（缓存按代际失效）
function setIndicatorLib(lib) {
  IND_LIB = lib || null;
  IND_GEN += 1;
}
function indicatorParams(id) {
  return IND_LIB && IND_LIB[String(id || '').toUpperCase()] ? IND_LIB[String(id || '').toUpperCase()].params : null;
}

// 关卡选中的指标（最多 5 个）在服务端算一次，随开局数据一起下发。
// 客户端只负责画，不再自己算指标，保证后台预览和真机完全一致。
function levelIndicators(level) {
  if (!level || !Array.isArray(level.candles)) return {};
  const hit = indCache.get(level);
  if (hit && hit.gen === IND_GEN) return hit.pack;
  const pack = indicators.computeFor(level.candles, level.indicators, IND_LIB);
  indCache.set(level, { gen: IND_GEN, pack });
  return pack;
}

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

function sliceLevel(level, indicatorLib) {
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
  let stepBars;
  let histStart;
  if (level.layout === 'inside') {
    // 闯关区根数由每跳配置决定，前置展示根数 = 窗口总根数 − 每跳合计（自适应，不写死）
    stepBars = normalizeStepBars(level, end);
    if (stepBars.length < 1 || stepBars.length > 50) throw new Error(`关卡 ${level.id} 决策跳数必须在 1~50`);
    const need = stepBars.reduce((x, y) => x + y, 0);
    if (end < need) {
      throw new Error(`关卡 ${level.id} 时间窗口只有 ${end} 根 K 线，少于闯关区需要的 ${need} 根（每跳合计），请拉长窗口`);
    }
    const playStartIdx = b + 1 - need;
    // 窗口本身够宽就按窗口留背景；窗口太窄（只够闯关区）时向前借 8 根，保证图表有上下文
    let wantBefore = end - need;
    if (wantBefore < 8) wantBefore = Math.max(8, Number(level.before) || 0);
    const bAbs = Math.max(0, Math.min(wantBefore, playStartIdx));
    history = candles.slice(playStartIdx - bAbs, playStartIdx);
    play = candles.slice(playStartIdx, b + 1);
    before = bAbs;
    histStart = playStartIdx - bAbs;
  } else {
    play = candles.slice(a, b + 1);
    before = Math.min(Number(level.before || 20), a);
    if (before < 1) throw new Error(`关卡 ${level.id} 历史背景不足，请把 start 往后挪`);
    history = candles.slice(a - before, a);
    stepBars = normalizeStepBars(level, play.length);
    if (stepBars.length < 1 || stepBars.length > 50) throw new Error(`关卡 ${level.id} 决策跳数必须在 1~50`);
    // 自适应：窗口比闯关区多出来的 K 线并入前置展示，只有窗口不够闯关区才报错
    const needL = stepBars.reduce((x, y) => x + y, 0);
    if (needL < play.length) {
      const extra = play.length - needL;
      history = history.concat(play.slice(0, extra));
      before += extra;
      play = play.slice(extra);
    }
    histStart = a - before;
  }
  const total = stepBars.reduce((x, y) => x + y, 0);
  if (total > play.length) {
    throw new Error(`关卡 ${level.id} 每跳合计 ${total} 根，超过时间窗口的 ${play.length} 根 K 线`);
  }
  // 预热 K 线只服务客户端“本地现算 MA/BOLL/MACD”那一路兜底：
  // 主图固定画六条均线（5/10/20/30/60/120），MA120 要 120 根，所以至少给 125 根；
  // 关卡额外勾选的长回看指标按指标库算，上限 200。指标副图走服务端 ind 整段数组，不靠这段。
  const legacyNeed = Math.min(200, Math.max(125, indicators.warmupBars(level.indicators, indicatorLib || IND_LIB)));
  const warmup = candles.slice(Math.max(0, histStart - legacyNeed), histStart);
  return {
    history,
    play,
    warmup,
    before,
    offset: histStart,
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

// 初始本金 10000；本关开局本金 = 10000 依次吃「本关之前」各关的收益（不含本关自己），
// 这样重玩第一关永远从 1 万起步，不会把上一把在本关赚的钱当成新本金。
const BASE_CASH = 10000;

// 玩家此刻“看得见的最后一根”：开局只有历史，之后是已经走出来的跳
function lastVisibleCandle(run) {
  if (Number(run.visibleEnd) > 0 && run.play[run.visibleEnd - 1]) return run.play[run.visibleEnd - 1];
  if (run.history && run.history.length) return run.history[run.history.length - 1];
  return run.play && run.play.length ? run.play[0] : null;
}

function portfolio(state) {
  const visible = lastVisibleCandle(state);
  const price = visible ? avgPrice(visible) : 0;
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
  const { history, play, warmup, before, offset, stepBars, stepStarts, totalBars } = sliceLevel(level);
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
    offset,
    stepBars,
    stepStarts,
    totalBars,
    stepIndex: 0,
    // 已经“走给玩家看”的闯关区根数：开局为 0，每做一次决策才揭示下一跳
    visibleEnd: 0,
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
  // 开局不揭示第一跳：玩家先看历史 K 线做第一个决策，动作提交后才把第一跳走给他看
  const group = [];
  return {
    runId: run.id,
    level: {
      id: level.id,
      name: level.name,
      pattern: level.pattern,
      note: level.note,
      story: level.story || '',
      kStory: level.kStory || '',
      frames: run.stepBars.length,
      before: run.history.length,
      stepBars: run.stepBars,
      totalBars: run.totalBars,
      indicators: level.indicators || [],
      indicatorMeta: (level.indicators || []).map(id => indicators.meta(id, indicatorParams(id))).filter(Boolean)
    },
    totalFrames: run.stepBars.length,
    totalBars: run.totalBars,
    frame: 1,
    stepBars: run.stepBars,
    hints: run.hints,
    unlocked: run.unlocked,
    ind: levelIndicators(level),
    indStart: run.offset || 0,
    history: run.history.map(c => publicCandle(c)),
    warmup: (run.warmup || []).map(c => publicCandle(c)),
    group: group.map(c => publicCandle(c)),
    candle: group.length ? publicCandle(group[0]) : null,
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
  // 成交价 = 玩家提交决策时看得见的最后一根（开局是历史最后一根），
  // 提交之后才把这一跳走给他看，避免“先看到未来再挂单”
  const visible = lastVisibleCandle(run);
  const price = visible ? avgPrice(visible) : groupPrice(group);
  run.prev = {
    stepIndex: run.stepIndex,
    visibleEnd: run.visibleEnd || 0,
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
    const revealStart = run.stepStarts[run.stepIndex];
    const revealCount = run.stepBars[run.stepIndex];
    run.visibleEnd = revealStart + revealCount;
    run.stepIndex += 1;
    run.updatedAt = nowIso();
    return { done: run.stepIndex >= run.stepBars.length, revealStart, revealCount, price: round(price, 2) };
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
  const revealStart = run.stepStarts[run.stepIndex];
  const revealCount = run.stepBars[run.stepIndex];
  run.visibleEnd = revealStart + revealCount;
  run.stepIndex += 1;
  run.updatedAt = nowIso();
  return { done: run.stepIndex >= run.stepBars.length, revealStart, revealCount, price: round(price, 2) };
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
  let minReturnPct = 0;
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length; j++) {
      const v = (ends[j] - ends[i]) / ends[i] * 100;
      if (v > maxReturnPct) maxReturnPct = v;
      if (v < minReturnPct) minReturnPct = v;
    }
  }
  maxReturnPct = round(maxReturnPct, 2);
  minReturnPct = round(minReturnPct, 2);

  // 星级口径（用户定）：
  //   正收益：按「本段最优收益」折算，最优＝5 星，0.00% 只给 1 星；
  //   负收益：按「本段最大亏损」折算 0~2 星，小亏还有 1-2 星，只有做到最差才是 0 星；
  //   本段没有任何正收益机会时，保本给 2 星封顶。
  let stars = 0;
  if (returnPct >= 0) {
    if (maxReturnPct > 0) {
      const r = returnPct / maxReturnPct;
      stars = r >= 1 ? 5 : clamp(Math.round(r * 5), 1, 5);
    } else {
      stars = 2;
    }
  } else if (minReturnPct < 0) {
    const lr = Math.min(1, returnPct / minReturnPct);
    stars = clamp(Math.round((1 - lr) * 2), 0, 2);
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
  const last = lastVisibleCandle(run);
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
    kStory: level.kStory || '',
    note: level.note || '',
    returnPct: result.returnPct,
    maxReturnPct: result.maxReturnPct,
    stars: result.stars,
    steps: result.steps,
    forcedClose: result.forcedClose,
    startCash: result.startCash,
    pnl: result.pnl,
    equity: round(run.cash, 2),
    totalPct: result.totalPct,
    play: run.play.map(c => publicCandle(c)),
    stepBars: run.stepBars,
    week: result.week
  };
}

module.exports = {
  BASE_CASH,
  avgPrice, publicCandle, sliceLevel, portfolio, createRun, startPayload,
  applyAction, calculateResult, resultPayload, groupOf, abandon,
  setIndicatorLib, levelIndicators
};
