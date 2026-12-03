/**
 * 常用技术指标，纯函数，无第三方依赖。
 * 输入 candles: [{date,open,close,high,low,volume}]
 * 输出数组与 candles 等长；预热期用 null 占位。
 */
function round2(n) {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function MA(values, n) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    out.push(i >= n - 1 ? sum / n : null);
  }
  return out;
}

function EMA(values, n) {
  const k = 2 / (n + 1);
  const out = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[0] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function SMACN(values, n, m) {
  const out = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[0] : (m * values[i] + (n - m) * prev) / n;
    out.push(prev);
  }
  return out;
}

function MACD(closes, fast = 12, slow = 26, signal = 9) {
  const e12 = EMA(closes, fast);
  const e26 = EMA(closes, slow);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = EMA(dif, signal);
  const hist = dif.map((v, i) => (v - dea[i]) * 2);
  return { dif: dif.map(round2), dea: dea.map(round2), hist: hist.map(round2) };
}

function KDJ(candles, n = 9, m1 = 3, m2 = 3) {
  const rsv = [];
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - n + 1);
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = start; j <= i; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    rsv.push(hh === ll ? 50 : (candles[i].close - ll) / (hh - ll) * 100);
  }
  const k = SMACN(rsv, m1, 1);
  const d = SMACN(k, m2, 1);
  const j = k.map((v, i) => 3 * v - 2 * d[i]);
  return { k: k.map(round2), d: d.map(round2), j: j.map(round2) };
}

function RSI(closes, n = 14) {
  const gains = [0];
  const losses = [0];
  for (let i = 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    gains.push(Math.max(ch, 0));
    losses.push(Math.max(-ch, 0));
  }
  const ag = SMACN(gains, n, 1);
  const al = SMACN(losses, n, 1);
  return closes.map((_, i) => al[i] === 0 ? 100 : 100 - 100 / (1 + ag[i] / al[i])).map(round2);
}

function BOLL(closes, n = 20, k = 2) {
  const mid = MA(closes, n);
  const up = [];
  const low = [];
  for (let i = 0; i < closes.length; i++) {
    if (mid[i] === null) { up.push(null); low.push(null); continue; }
    let sum = 0;
    for (let j = i - n + 1; j <= i; j++) sum += (closes[j] - mid[i]) ** 2;
    const sd = Math.sqrt(sum / n);
    up.push(mid[i] + k * sd);
    low.push(mid[i] - k * sd);
  }
  return { mid: mid.map(round2), up: up.map(round2), low: low.map(round2) };
}

function ATR(candles, n = 14) {
  const tr = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) { tr.push(c.high - c.low); continue; }
    const prev = candles[i - 1].close;
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev)));
  }
  const out = [];
  let prev = tr[0];
  for (let i = 0; i < tr.length; i++) {
    prev = i === 0 ? tr[0] : (prev * (n - 1) + tr[i]) / n;
    out.push(prev);
  }
  return out.map(round2);
}

function volumeMA(candles, n = 5) {
  return MA(candles.map(c => c.volume || 0), n).map(round2);
}

function computeAll(candles) {
  const closes = candles.map(c => c.close);
  const macd = MACD(closes);
  const kdj = KDJ(candles);
  const boll = BOLL(closes);
  return {
    ma5: MA(closes, 5).map(round2),
    ma10: MA(closes, 10).map(round2),
    ma20: MA(closes, 20).map(round2),
    ema12: EMA(closes, 12).map(round2),
    ema26: EMA(closes, 26).map(round2),
    macd,
    kdj,
    rsi14: RSI(closes, 14),
    boll,
    atr14: ATR(candles, 14),
    volMa5: volumeMA(candles, 5),
    volMa10: volumeMA(candles, 10)
  };
}

function lastValue(arr) {
  if (!Array.isArray(arr) || !arr.length) return null;
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return arr[i];
  return null;
}

function snapshot(candles) {
  const all = computeAll(candles);
  const c = candles[candles.length - 1];
  return {
    date: c.date,
    close: c.close,
    ma5: lastValue(all.ma5),
    ma10: lastValue(all.ma10),
    ma20: lastValue(all.ma20),
    macd: {
      dif: lastValue(all.macd.dif),
      dea: lastValue(all.macd.dea),
      hist: lastValue(all.macd.hist)
    },
    kdj: {
      k: lastValue(all.kdj.k),
      d: lastValue(all.kdj.d),
      j: lastValue(all.kdj.j)
    },
    rsi14: lastValue(all.rsi14),
    boll: {
      mid: lastValue(all.boll.mid),
      up: lastValue(all.boll.up),
      low: lastValue(all.boll.low)
    },
    atr14: lastValue(all.atr14),
    volMa5: lastValue(all.volMa5),
    volMa10: lastValue(all.volMa10)
  };
}

module.exports = { MA, EMA, SMACN, MACD, KDJ, RSI, BOLL, ATR, volumeMA, computeAll, snapshot };
