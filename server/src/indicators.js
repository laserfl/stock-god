/**
 * 常用技术指标库（纯函数，无第三方依赖）。
 * 输入 candles: [{date,open,close,high,low,volume}]
 * 输出数组与 candles 等长；预热期用 null 占位。
 *
 * REGISTRY 是唯一的指标元数据源：后台勾选、关卡数据、客户端渲染都读它。
 * type: overlay = 主图叠加；pane = 副图
 */

function round2(n) {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function nums(candles, key) {
  return candles.map(c => Number(c[key]) || 0);
}

// ---------- 基础算子 ----------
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

// Wilder 平滑（RSI/ATR/DMI 用）
function RMA(values, n) {
  const out = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[0] : (prev * (n - 1) + values[i]) / n;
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

function WMA(values, n) {
  const out = [];
  const denom = n * (n + 1) / 2;
  for (let i = 0; i < values.length; i++) {
    if (i < n - 1) { out.push(null); continue; }
    let s = 0;
    for (let j = 0; j < n; j++) s += values[i - j] * (n - j);
    out.push(s / denom);
  }
  return out;
}

function HMA(values, n) {
  const half = WMA(values, Math.max(1, Math.floor(n / 2)));
  const full = WMA(values, n);
  const diff = values.map((_, i) => (half[i] == null || full[i] == null) ? null : 2 * half[i] - full[i]);
  // WMA 不接受 null，先把 null 用前面的有效值补上再算
  let last = null;
  const filled = diff.map(v => { if (v != null) last = v; return last == null ? 0 : last; });
  const out = WMA(filled, Math.max(1, Math.round(Math.sqrt(n))));
  return out.map((v, i) => diff[i] == null ? null : v);
}

function stdev(values, n, mean) {
  const out = [];
  for (let i = 0; i < values.length; i++) {
    if (i < n - 1) { out.push(null); continue; }
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += (values[j] - mean[i]) ** 2;
    out.push(Math.sqrt(s / n));
  }
  return out;
}

function HHV(values, n) {
  return values.map((_, i) => {
    if (i < n - 1) return null;
    let m = -Infinity;
    for (let j = i - n + 1; j <= i; j++) m = Math.max(m, values[j]);
    return m;
  });
}

function LLV(values, n) {
  return values.map((_, i) => {
    if (i < n - 1) return null;
    let m = Infinity;
    for (let j = i - n + 1; j <= i; j++) m = Math.min(m, values[j]);
    return m;
  });
}

// ---------- 指标实现：返回 { KEY: number[] } ----------

function MACD(candles) {
  const closes = nums(candles, 'close');
  const e12 = EMA(closes, 12);
  const e26 = EMA(closes, 26);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = EMA(dif, 9);
  const hist = dif.map((v, i) => (v - dea[i]) * 2);
  return { DIF: dif.map(round2), DEA: dea.map(round2), HIST: hist.map(round2) };
}

function KDJ(candles) {
  const rsv = [];
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - 8);
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = start; j <= i; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    rsv.push(hh === ll ? 50 : (candles[i].close - ll) / (hh - ll) * 100);
  }
  const k = SMACN(rsv, 3, 1);
  const d = SMACN(k, 3, 1);
  const j = k.map((v, i) => 3 * v - 2 * d[i]);
  return { K: k.map(round2), D: d.map(round2), J: j.map(round2) };
}

function RSI(candles, n = 14) {
  const closes = nums(candles, 'close');
  const gains = [0];
  const losses = [0];
  for (let i = 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    gains.push(Math.max(ch, 0));
    losses.push(Math.max(-ch, 0));
  }
  const ag = RMA(gains, n);
  const al = RMA(losses, n);
  return { RSI: closes.map((_, i) => al[i] === 0 ? 100 : 100 - 100 / (1 + ag[i] / al[i])).map(round2) };
}

function BOLL(candles) {
  const closes = nums(candles, 'close');
  const mid = MA(closes, 20);
  const sd = stdev(closes, 20, mid);
  return {
    UP: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] + 2 * sd[i])),
    MID: mid.map(round2),
    LOW: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] - 2 * sd[i]))
  };
}

// 标准差通道：收盘价 ± 2σ（20），与 BOLL 同源，单独列出方便对照
function STDCH(candles) {
  const closes = nums(candles, 'close');
  const mid = MA(closes, 20);
  const sd = stdev(closes, 20, mid);
  return {
    UPPER: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] + 2 * sd[i])),
    MID: mid.map(round2),
    LOWER: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] - 2 * sd[i]))
  };
}

function EXPMA(candles) {
  const closes = nums(candles, 'close');
  return { EMA12: EMA(closes, 12).map(round2), EMA26: EMA(closes, 26).map(round2) };
}

function MA_LINES(candles) {
  const closes = nums(candles, 'close');
  return { MA5: MA(closes, 5).map(round2), MA10: MA(closes, 10).map(round2), MA20: MA(closes, 20).map(round2) };
}

function WMA_LINES(candles) {
  const closes = nums(candles, 'close');
  return { WMA10: WMA(closes, 10).map(round2), WMA30: WMA(closes, 30).map(round2) };
}

function HMA_LINE(candles) {
  const closes = nums(candles, 'close');
  return { HMA: HMA(closes, 9).map(round2) };
}

function KAMA(candles) {
  const closes = nums(candles, 'close');
  const n = 10, fast = 2, slow = 30;
  const out = [];
  let prev = closes[0];
  for (let i = 0; i < closes.length; i++) {
    if (i < n) { out.push(i === 0 ? closes[0] : null); if (i > 0) prev = closes[i]; continue; }
    const change = Math.abs(closes[i] - closes[i - n]);
    let vol = 0;
    for (let j = i - n + 1; j <= i; j++) vol += Math.abs(closes[j] - closes[j - 1]);
    const er = vol === 0 ? 0 : change / vol;
    const sc = (er * (2 / (fast + 1) - 2 / (slow + 1)) + 2 / (slow + 1)) ** 2;
    prev = prev + sc * (closes[i] - prev);
    out.push(prev);
  }
  return { KAMA: out.map(round2) };
}

function PPO(candles) {
  const closes = nums(candles, 'close');
  const e12 = EMA(closes, 12);
  const e26 = EMA(closes, 26);
  const ppo = closes.map((_, i) => e26[i] === 0 ? 0 : (e12[i] - e26[i]) / e26[i] * 100);
  const sig = EMA(ppo, 9);
  return {
    PPO: ppo.map(round2),
    SIGNAL: sig.map(round2),
    HIST: ppo.map((v, i) => round2(v - sig[i]))
  };
}

function TRIX(candles) {
  const closes = nums(candles, 'close');
  const e1 = EMA(closes, 12);
  const e2 = EMA(e1, 12);
  const e3 = EMA(e2, 12);
  const trix = e3.map((v, i) => i === 0 ? null : (v - e3[i - 1]) / (e3[i - 1] || 1) * 100);
  const filled = trix.map(v => v == null ? 0 : v);
  const sig = MA(filled, 9);
  return { TRIX: trix.map(round2), SIGNAL: sig.map(round2) };
}

function SAR(candles, step = 0.02, max = 0.2) {
  const out = [];
  let long = true;
  let af = step;
  let ep = candles[0].high;
  let sar = candles[0].low;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) { out.push(round2(sar)); continue; }
    sar = sar + af * (ep - sar);
    if (long) {
      if (c.low < sar) { long = false; sar = ep; ep = c.low; af = step; }
      else if (c.high > ep) { ep = c.high; af = Math.min(max, af + step); }
      if (c.low < sar) { long = false; sar = ep; ep = c.low; af = step; }
      if (long) sar = Math.min(sar, candles[i - 1].low, c.low);
    } else {
      if (c.high > sar) { long = true; sar = ep; ep = c.high; af = step; }
      else if (c.low < ep) { ep = c.low; af = Math.min(max, af + step); }
      if (c.high > sar) { long = true; sar = ep; ep = c.high; af = step; }
      if (!long) sar = Math.max(sar, candles[i - 1].high, c.high);
    }
    out.push(round2(sar));
  }
  return { SAR: out };
}

function ATR(candles, n = 14) {
  const tr = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) { tr.push(c.high - c.low); continue; }
    const prev = candles[i - 1].close;
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev)));
  }
  return RMA(tr, n).map(round2);
}

function SuperTrend(candles, n = 10, mul = 3) {
  const atr = ATR(candles, n);
  const closes = nums(candles, 'close');
  const upper = [], lower = [], line = [];
  let trend = 1;
  let prevUp = null, prevLow = null;
  for (let i = 0; i < candles.length; i++) {
    const mid = (candles[i].high + candles[i].low) / 2;
    let u = mid + mul * (atr[i] || 0);
    let l = mid - mul * (atr[i] || 0);
    if (prevUp != null && (u > prevUp || closes[i - 1] < prevUp)) { /* keep */ } else if (prevUp != null) u = prevUp;
    if (prevLow != null && (l < prevLow || closes[i - 1] > prevLow)) { /* keep */ } else if (prevLow != null) l = prevLow;
    if (i === 0) { trend = 1; }
    else if (closes[i] > (prevUp == null ? u : prevUp)) trend = 1;
    else if (closes[i] < (prevLow == null ? l : prevLow)) trend = -1;
    upper.push(round2(u));
    lower.push(round2(l));
    line.push(round2(trend === 1 ? l : u));
    prevUp = u; prevLow = l;
  }
  return { ST: line, UPPER: upper, LOWER: lower };
}

function Ichimoku(candles) {
  const highs = nums(candles, 'high');
  const lows = nums(candles, 'low');
  const mid = (n) => highs.map((_, i) => {
    if (i < n - 1) return null;
    let h = -Infinity, l = Infinity;
    for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, highs[j]); l = Math.min(l, lows[j]); }
    return round2((h + l) / 2);
  });
  const tenkan = mid(9), kijun = mid(26), spanB = mid(52);
  const spanA = tenkan.map((v, i) => (v == null || kijun[i] == null) ? null : round2((v + kijun[i]) / 2));
  return { TENKAN: tenkan, KIJUN: kijun, SPANA: spanA, SPANB: spanB };
}

function Aroon(candles, n = 25) {
  const highs = nums(candles, 'high');
  const lows = nums(candles, 'low');
  const up = [], down = [];
  for (let i = 0; i < candles.length; i++) {
    if (i < n) { up.push(null); down.push(null); continue; }
    let hi = -Infinity, hiAt = i, lo = Infinity, loAt = i;
    for (let j = i - n; j <= i; j++) {
      if (highs[j] >= hi) { hi = highs[j]; hiAt = j; }
      if (lows[j] <= lo) { lo = lows[j]; loAt = j; }
    }
    up.push(round2((n - (i - hiAt)) / n * 100));
    down.push(round2((n - (i - loAt)) / n * 100));
  }
  return { UP: up, DOWN: down };
}

function Vortex(candles, n = 14) {
  const vmP = [], vmM = [], tr = [];
  for (let i = 0; i < candles.length; i++) {
    if (i === 0) { vmP.push(0); vmM.push(0); tr.push(candles[0].high - candles[0].low); continue; }
    const c = candles[i], p = candles[i - 1];
    vmP.push(Math.abs(c.high - p.low));
    vmM.push(Math.abs(c.low - p.high));
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  const sp = MA(vmP, n), sm = MA(vmM, n), st = MA(tr, n);
  return {
    VIP: sp.map((v, i) => v == null || !st[i] ? null : round2(v / st[i])),
    VIM: sm.map((v, i) => v == null || !st[i] ? null : round2(v / st[i]))
  };
}

function Williams(candles, n = 14) {
  return {
    'W%R': candles.map((c, i) => {
      if (i < n - 1) return null;
      let h = -Infinity, l = Infinity;
      for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, candles[j].high); l = Math.min(l, candles[j].low); }
      return h === l ? null : round2((h - c.close) / (h - l) * -100);
    })
  };
}

function CCI(candles, n = 20) {
  const tp = candles.map(c => (c.high + c.low + c.close) / 3);
  const ma = MA(tp, n);
  return {
    CCI: tp.map((v, i) => {
      if (ma[i] == null) return null;
      let dev = 0;
      for (let j = i - n + 1; j <= i; j++) dev += Math.abs(tp[j] - ma[i]);
      const md = dev / n;
      return md === 0 ? 0 : round2((v - ma[i]) / (0.015 * md));
    })
  };
}

function ROC(candles, n = 12) {
  const closes = nums(candles, 'close');
  return { ROC: closes.map((v, i) => i < n || !closes[i - n] ? null : round2((v - closes[i - n]) / closes[i - n] * 100)) };
}

function BIAS(candles) {
  const closes = nums(candles, 'close');
  const ma6 = MA(closes, 6), ma12 = MA(closes, 12);
  return {
    BIAS6: closes.map((v, i) => ma6[i] ? round2((v - ma6[i]) / ma6[i] * 100) : null),
    BIAS12: closes.map((v, i) => ma12[i] ? round2((v - ma12[i]) / ma12[i] * 100) : null)
  };
}

function TSI(candles) {
  const closes = nums(candles, 'close');
  const ch = closes.map((v, i) => i === 0 ? 0 : v - closes[i - 1]);
  const e = EMA(EMA(ch, 25), 13);
  const abs = EMA(EMA(ch.map(Math.abs), 25), 13);
  return { TSI: e.map((v, i) => abs[i] === 0 ? 0 : round2(v / abs[i] * 100)) };
}

function UO(candles) {
  const bp = [], tr = [];
  for (let i = 0; i < candles.length; i++) {
    if (i === 0) { bp.push(0); tr.push(candles[0].high - candles[0].low); continue; }
    const c = candles[i], p = candles[i - 1];
    bp.push(c.close - Math.min(c.low, p.close));
    tr.push(Math.max(c.high, p.close) - Math.min(c.low, p.close));
  }
  const avg = (n) => bp.map((_, i) => {
    if (i < n) return null;
    let b = 0, t = 0;
    for (let j = i - n + 1; j <= i; j++) { b += bp[j]; t += tr[j]; }
    return t === 0 ? 0 : b / t;
  });
  const a7 = avg(7), a14 = avg(14), a28 = avg(28);
  return { UO: a7.map((v, i) => (v == null || a14[i] == null || a28[i] == null) ? null : round2(100 * (4 * v + 2 * a14[i] + a28[i]) / 7)) };
}

function Awesome(candles) {
  const med = candles.map(c => (c.high + c.low) / 2);
  const a5 = MA(med, 5), a34 = MA(med, 34);
  return { AO: med.map((_, i) => (a5[i] == null || a34[i] == null) ? null : round2(a5[i] - a34[i])) };
}

function Fisher(candles, n = 10) {
  const out = [];
  let prev = 0, prevVal = 0;
  for (let i = 0; i < candles.length; i++) {
    if (i < n - 1) { out.push(null); continue; }
    let h = -Infinity, l = Infinity;
    for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, candles[j].high); l = Math.min(l, candles[j].low); }
    const v = h === l ? 0 : (candles[i].close - l) / (h - l) * 2 - 1;
    const clipped = Math.max(-0.999, Math.min(0.999, v));
    const fish = 0.5 * Math.log((1 + clipped) / (1 - clipped)) + 0.5 * prev;
    prev = fish;
    out.push(round2(fish));
  }
  return { FISHER: out };
}

function Donchian(candles, n = 20) {
  const highs = nums(candles, 'high');
  const lows = nums(candles, 'low');
  const up = HHV(highs, n), low = LLV(lows, n);
  return {
    UPPER: up.map(round2),
    MID: up.map((v, i) => (v == null || low[i] == null) ? null : round2((v + low[i]) / 2)),
    LOWER: low.map(round2)
  };
}

function ATRPct(candles) {
  const atr = ATR(candles, 14);
  return {
    ATRP: atr.map((v, i) => {
      if (v == null || i < 20) return null;
      const from = Math.max(0, i - 100);
      let cnt = 0;
      for (let j = from; j <= i; j++) if (atr[j] != null && atr[j] <= v) cnt++;
      return round2(cnt / (i - from + 1) * 100);
    })
  };
}

function VolumeMA(candles) {
  const vols = nums(candles, 'volume');
  return { VMA5: MA(vols, 5).map(round2), VMA10: MA(vols, 10).map(round2), VOL: vols.map(round2) };
}

function OBV(candles) {
  const out = [];
  let acc = 0;
  for (let i = 0; i < candles.length; i++) {
    if (i > 0) {
      if (candles[i].close > candles[i - 1].close) acc += candles[i].volume || 0;
      else if (candles[i].close < candles[i - 1].close) acc -= candles[i].volume || 0;
    }
    out.push(acc);
  }
  return { OBV: out.map(round2) };
}

function VolRatio(candles) {
  const vols = nums(candles, 'volume');
  const ma5 = MA(vols, 5);
  return { RATIO: vols.map((v, i) => ma5[i] ? round2(v / ma5[i]) : null) };
}

function MFI(candles, n = 14) {
  const tp = candles.map(c => (c.high + c.low + c.close) / 3);
  const pos = [], neg = [];
  for (let i = 0; i < candles.length; i++) {
    const flow = tp[i] * (candles[i].volume || 0);
    if (i === 0) { pos.push(0); neg.push(0); continue; }
    pos.push(tp[i] > tp[i - 1] ? flow : 0);
    neg.push(tp[i] < tp[i - 1] ? flow : 0);
  }
  return {
    MFI: tp.map((_, i) => {
      if (i < n) return null;
      let p = 0, m = 0;
      for (let j = i - n + 1; j <= i; j++) { p += pos[j]; m += neg[j]; }
      return m === 0 ? 100 : round2(100 - 100 / (1 + p / m));
    })
  };
}

// ---------- 元数据表 ----------
const GOLD = '#E8A317', BLUE = '#2F6FBF', PURPLE = '#8E56C4', RED = '#E5372A';
const TEAL = '#1F9E8F', ORANGE = '#E5853C', GRAY = '#7A8794', PINK = '#D96A9A';

const REGISTRY = [
  { id: 'MA', name: 'MA 均线', type: 'overlay', desc: '5/10/20 日简单移动均线', fn: MA_LINES,
    keys: [{ k: 'MA5', n: 'MA5', c: GOLD }, { k: 'MA10', n: 'MA10', c: BLUE }, { k: 'MA20', n: 'MA20', c: PURPLE }] },
  { id: 'EXPMA', name: 'EXPMA 指数均线', type: 'overlay', desc: 'EMA12 / EMA26', fn: EXPMA,
    keys: [{ k: 'EMA12', n: 'EMA12', c: ORANGE }, { k: 'EMA26', n: 'EMA26', c: TEAL }] },
  { id: 'WMA', name: 'WMA 加权均线', type: 'overlay', desc: '10 / 30 日加权均线', fn: WMA_LINES,
    keys: [{ k: 'WMA10', n: 'WMA10', c: GOLD }, { k: 'WMA30', n: 'WMA30', c: PURPLE }] },
  { id: 'HMA', name: 'HMA 赫尔均线', type: 'overlay', desc: '9 日 Hull MA，跟随更紧', fn: HMA_LINE,
    keys: [{ k: 'HMA', n: 'HMA9', c: RED }] },
  { id: 'KAMA', name: 'KAMA 自适应均线', type: 'overlay', desc: 'Kaufman 10/2/30', fn: KAMA,
    keys: [{ k: 'KAMA', n: 'KAMA', c: BLUE }] },
  { id: 'BOLL', name: 'BOLL 布林带', type: 'overlay', desc: '20 日中轨 ± 2σ', fn: BOLL,
    keys: [{ k: 'UP', n: 'UP', c: GOLD }, { k: 'MID', n: 'MID', c: BLUE }, { k: 'LOW', n: 'LOW', c: GOLD }] },
  { id: 'STDCH', name: '标准差通道', type: 'overlay', desc: '收盘价 ± 2σ（20）', fn: STDCH,
    keys: [{ k: 'UPPER', n: 'UP', c: PURPLE }, { k: 'MID', n: 'MID', c: GRAY }, { k: 'LOWER', n: 'LOW', c: PURPLE }] },
  { id: 'DONCH', name: '唐奇安通道', type: 'overlay', desc: '20 日最高/最低通道', fn: Donchian,
    keys: [{ k: 'UPPER', n: 'UP', c: RED }, { k: 'MID', n: 'MID', c: GRAY }, { k: 'LOWER', n: 'LOW', c: TEAL }] },
  { id: 'SAR', name: 'SAR 抛物线', type: 'overlay', desc: '0.02/0.2 转向点', kind: 'dot', fn: SAR,
    keys: [{ k: 'SAR', n: 'SAR', c: PURPLE, kind: 'dot' }] },
  { id: 'ST', name: 'SuperTrend', type: 'overlay', desc: 'ATR10 × 3 趋势线', fn: SuperTrend,
    keys: [{ k: 'ST', n: 'ST', c: RED }, { k: 'UPPER', n: 'UP', c: GRAY }, { k: 'LOWER', n: 'LOW', c: GRAY }] },
  { id: 'ICHIMOKU', name: 'Ichimoku 一目均衡', type: 'overlay', desc: '转换/基准/先行带', fn: Ichimoku,
    keys: [{ k: 'TENKAN', n: '转换', c: RED }, { k: 'KIJUN', n: '基准', c: BLUE }, { k: 'SPANA', n: '先A', c: TEAL }, { k: 'SPANB', n: '先B', c: ORANGE }] },
  { id: 'MACD', name: 'MACD', type: 'pane', zero: true, desc: '12/26/9', fn: MACD,
    keys: [{ k: 'DIF', n: 'DIF', c: GOLD }, { k: 'DEA', n: 'DEA', c: BLUE }, { k: 'HIST', n: 'MACD', c: RED, kind: 'bar' }] },
  { id: 'KDJ', name: 'KDJ', type: 'pane', range: [0, 100], desc: '9/3/3', fn: KDJ,
    keys: [{ k: 'K', n: 'K', c: GOLD }, { k: 'D', n: 'D', c: BLUE }, { k: 'J', n: 'J', c: PURPLE }] },
  { id: 'RSI', name: 'RSI 相对强弱', type: 'pane', range: [0, 100], desc: '14 日', fn: RSI,
    keys: [{ k: 'RSI', n: 'RSI14', c: RED }] },
  { id: 'MFI', name: 'MFI 资金流量（FMI）', type: 'pane', range: [0, 100], desc: '14 日量价资金流', fn: MFI,
    keys: [{ k: 'MFI', n: 'MFI14', c: PURPLE }] },
  { id: 'PPO', name: 'PPO', type: 'pane', zero: true, desc: '百分比化 MACD', fn: PPO,
    keys: [{ k: 'PPO', n: 'PPO', c: GOLD }, { k: 'SIGNAL', n: 'SIG', c: BLUE }, { k: 'HIST', n: '柱', c: RED, kind: 'bar' }] },
  { id: 'TRIX', name: 'TRIX 三重指数', type: 'pane', zero: true, desc: '12/9', fn: TRIX,
    keys: [{ k: 'TRIX', n: 'TRIX', c: TEAL }, { k: 'SIGNAL', n: 'MA9', c: ORANGE }] },
  { id: 'AROON', name: 'Aroon 阿隆', type: 'pane', range: [0, 100], desc: '25 日', fn: Aroon,
    keys: [{ k: 'UP', n: 'UP', c: RED }, { k: 'DOWN', n: 'DOWN', c: TEAL }] },
  { id: 'VORTEX', name: 'Vortex 涡流', type: 'pane', zero: true, desc: '14 日 VI+/VI−', fn: Vortex,
    keys: [{ k: 'VIP', n: 'VI+', c: RED }, { k: 'VIM', n: 'VI−', c: TEAL }] },
  { id: 'WILLR', name: 'Williams %R', type: 'pane', range: [-100, 0], desc: '14 日威廉指标', fn: Williams,
    keys: [{ k: 'W%R', n: 'W%R', c: PURPLE }] },
  { id: 'CCI', name: 'CCI 顺势指标', type: 'pane', zero: true, desc: '20 日', fn: CCI,
    keys: [{ k: 'CCI', n: 'CCI', c: ORANGE }] },
  { id: 'ROC', name: 'ROC 变动率', type: 'pane', zero: true, desc: '12 日', fn: ROC,
    keys: [{ k: 'ROC', n: 'ROC', c: BLUE }] },
  { id: 'BIAS', name: 'BIAS 乖离率', type: 'pane', zero: true, desc: '6 / 12 日', fn: BIAS,
    keys: [{ k: 'BIAS6', n: 'BIAS6', c: GOLD }, { k: 'BIAS12', n: 'BIAS12', c: PURPLE }] },
  { id: 'TSI', name: 'TSI 真实强弱', type: 'pane', zero: true, desc: '25/13', fn: TSI,
    keys: [{ k: 'TSI', n: 'TSI', c: TEAL }] },
  { id: 'UO', name: 'Ultimate Oscillator', type: 'pane', range: [0, 100], desc: '7/14/28', fn: UO,
    keys: [{ k: 'UO', n: 'UO', c: ORANGE }] },
  { id: 'AO', name: 'Awesome Oscillator', type: 'pane', zero: true, desc: '5/34 中价差', fn: Awesome,
    keys: [{ k: 'AO', n: 'AO', c: RED, kind: 'bar' }] },
  { id: 'FISHER', name: 'Fisher Transform', type: 'pane', zero: true, desc: '10 日', fn: Fisher,
    keys: [{ k: 'FISHER', n: 'FISHER', c: PURPLE }] },
  { id: 'ATRP', name: 'ATR 分位', type: 'pane', range: [0, 100], desc: 'ATR14 的 100 日分位', fn: ATRPct,
    keys: [{ k: 'ATRP', n: 'ATR%', c: BLUE }] },
  { id: 'VOLMA', name: '成交量 MA', type: 'pane', desc: '5 / 10 日均量', fn: VolumeMA,
    keys: [{ k: 'VMA5', n: 'VMA5', c: GOLD }, { k: 'VMA10', n: 'VMA10', c: BLUE }] },
  { id: 'OBV', name: 'OBV 能量潮', type: 'pane', zero: true, desc: '累计成交量', fn: OBV,
    keys: [{ k: 'OBV', n: 'OBV', c: TEAL }] },
  { id: 'VOLR', name: '量比', type: 'pane', desc: '当日量 / 5 日均量', fn: VolRatio,
    keys: [{ k: 'RATIO', n: '量比', c: ORANGE }] }
];

const BY_ID = new Map(REGISTRY.map(r => [r.id, r]));

function shortName(name, id) {
  const s = String(name || id).replace(/（.*?）|\(.*?\)/g, '').trim();
  if (s === id) return id;
  const first = s.split(/\s+/)[0];
  if (first.length <= 6) return first;
  return s.slice(0, 6);
}

function meta(id) {
  const r = BY_ID.get(String(id || '').toUpperCase());
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    short: shortName(r.name, r.id),
    type: r.type,
    desc: r.desc,
    keys: r.keys.map(k => ({ k: k.k, n: k.n, c: k.c, kind: k.kind || 'line' }))
  };
}

function list() {
  return REGISTRY.map(r => ({ id: r.id, name: r.name, type: r.type, desc: r.desc }));
}

// 计算指定指标，返回 { ID: {type, zero, range, keys, series} }
function computeFor(candles, ids) {
  const out = {};
  const wanted = Array.isArray(ids) && ids.length ? ids : REGISTRY.map(r => r.id);
  for (const raw of wanted) {
    const id = String(raw || '').toUpperCase();
    const def = BY_ID.get(id);
    if (!def) continue;
    let series;
    try { series = def.fn(candles); } catch (e) { continue; }
    out[id] = {
      id,
      type: def.type,
      zero: !!def.zero,
      range: def.range || null,
      keys: def.keys.map(k => ({ k: k.k, n: k.n, c: k.c, kind: k.kind || 'line' })),
      series
    };
  }
  return out;
}

function computeAll(candles) {
  const ma = MA_LINES(candles);
  const macd = MACD(candles);
  const kdj = KDJ(candles);
  const boll = BOLL(candles);
  const ema = EXPMA(candles);
  const rsi = RSI(candles);
  const volma = VolumeMA(candles);
  return {
    ma5: ma.MA5, ma10: ma.MA10, ma20: ma.MA20,
    ema12: ema.EMA12, ema26: ema.EMA26,
    macd: { dif: macd.DIF, dea: macd.DEA, hist: macd.HIST },
    kdj: { k: kdj.K, d: kdj.D, j: kdj.J },
    rsi14: rsi.RSI,
    boll: { mid: boll.MID, up: boll.UP, low: boll.LOW },
    atr14: ATR(candles, 14),
    volMa5: volma.VMA5, volMa10: volma.VMA10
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
    macd: { dif: lastValue(all.macd.dif), dea: lastValue(all.macd.dea), hist: lastValue(all.macd.hist) },
    kdj: { k: lastValue(all.kdj.k), d: lastValue(all.kdj.d), j: lastValue(all.kdj.j) },
    rsi14: lastValue(all.rsi14),
    boll: { mid: lastValue(all.boll.mid), up: lastValue(all.boll.up), low: lastValue(all.boll.low) },
    atr14: lastValue(all.atr14),
    volMa5: lastValue(all.volMa5),
    volMa10: lastValue(all.volMa10)
  };
}

// 只保留最后 N 根，给预览用的轻量快照
function tailSnapshot(candles, ids) {
  const map = computeFor(candles, ids);
  const out = {};
  for (const id of Object.keys(map)) {
    out[id] = {};
    for (const k of map[id].keys) out[id][k.k] = lastValue(map[id].series[k.k]);
  }
  return out;
}

module.exports = {
  MA, EMA, RMA, SMACN, WMA, HMA, MACD, KDJ, RSI, BOLL, ATR, volumeMA: VolumeMA,
  computeAll, snapshot, computeFor, list, meta, tailSnapshot, REGISTRY
};
