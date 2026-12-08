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

// 参数取值：非法/缺省时回落到默认值，后台改参数不会把指标算崩
function num(v, d) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
}
function ival(v, d) {
  return Math.max(1, Math.round(num(v, d)));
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

function MACD(candles, p = {}) {
  const fast = ival(p.fast, 12), slow = ival(p.slow, 26), sig = ival(p.sig, 9);
  const closes = nums(candles, 'close');
  const e12 = EMA(closes, fast);
  const e26 = EMA(closes, slow);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = EMA(dif, sig);
  const hist = dif.map((v, i) => (v - dea[i]) * 2);
  return { DIF: dif.map(round2), DEA: dea.map(round2), HIST: hist.map(round2) };
}

function KDJ(candles, p = {}) {
  const n = ival(p.n, 9), s1 = ival(p.s1, 3), s2 = ival(p.s2, 3);
  const rsv = [];
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - (n - 1));
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = start; j <= i; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    rsv.push(hh === ll ? 50 : (candles[i].close - ll) / (hh - ll) * 100);
  }
  const k = SMACN(rsv, s1, 1);
  const d = SMACN(k, s2, 1);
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

function BOLL(candles, p = {}) {
  const n = ival(p.n, 20), k = num(p.k, 2);
  const closes = nums(candles, 'close');
  const mid = MA(closes, n);
  const sd = stdev(closes, n, mid);
  return {
    UP: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] + k * sd[i])),
    MID: mid.map(round2),
    LOW: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] - k * sd[i]))
  };
}

// 标准差通道：收盘价 ± kσ（默认 20），与 BOLL 同源，单独列出方便对照
function STDCH(candles, p = {}) {
  const n = ival(p.n, 20), k = num(p.k, 2);
  const closes = nums(candles, 'close');
  const mid = MA(closes, n);
  const sd = stdev(closes, n, mid);
  return {
    UPPER: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] + k * sd[i])),
    MID: mid.map(round2),
    LOWER: closes.map((_, i) => mid[i] == null ? null : round2(mid[i] - k * sd[i]))
  };
}

function EXPMA(candles, p = {}) {
  const fast = ival(p.fast, 12), slow = ival(p.slow, 26);
  const closes = nums(candles, 'close');
  return { ['EMA' + fast]: EMA(closes, fast).map(round2), ['EMA' + slow]: EMA(closes, slow).map(round2) };
}

// 六条均线：默认 5/10/20/30/60/120。周期允许后台改，同值自动去重。
const MA_SLOTS = [
  ['a', 5], ['b', 10], ['c', 20], ['d', 30], ['e', 60], ['f', 120]
];

function MA_LINES(candles, p = {}) {
  const closes = nums(candles, 'close');
  const out = {};
  for (const [k, def] of MA_SLOTS) {
    const n = ival(p[k], def);
    if (out['MA' + n]) continue;
    out['MA' + n] = MA(closes, n).map(round2);
  }
  return out;
}

function WMA_LINES(candles, p = {}) {
  const a = ival(p.a, 10), b = ival(p.b, 30);
  const closes = nums(candles, 'close');
  return { ['WMA' + a]: WMA(closes, a).map(round2), ['WMA' + b]: WMA(closes, b).map(round2) };
}

function HMA_LINE(candles, p = {}) {
  const n = ival(p.n, 9);
  const closes = nums(candles, 'close');
  return { HMA: HMA(closes, n).map(round2) };
}

function KAMA(candles, p = {}) {
  const closes = nums(candles, 'close');
  const n = ival(p.n, 10), fast = ival(p.fast, 2), slow = ival(p.slow, 30);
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

function PPO(candles, p = {}) {
  const fast = ival(p.fast, 12), slow = ival(p.slow, 26), sigN = ival(p.sig, 9);
  const closes = nums(candles, 'close');
  const e12 = EMA(closes, fast);
  const e26 = EMA(closes, slow);
  const ppo = closes.map((_, i) => e26[i] === 0 ? 0 : (e12[i] - e26[i]) / e26[i] * 100);
  const sig = EMA(ppo, sigN);
  return {
    PPO: ppo.map(round2),
    SIGNAL: sig.map(round2),
    HIST: ppo.map((v, i) => round2(v - sig[i]))
  };
}

function TRIX(candles, p = {}) {
  const n = ival(p.n, 12), sigN = ival(p.sig, 9);
  const closes = nums(candles, 'close');
  const e1 = EMA(closes, n);
  const e2 = EMA(e1, n);
  const e3 = EMA(e2, n);
  const trix = e3.map((v, i) => i === 0 ? null : (v - e3[i - 1]) / (e3[i - 1] || 1) * 100);
  const filled = trix.map(v => v == null ? 0 : v);
  const sig = MA(filled, sigN);
  return { TRIX: trix.map(round2), SIGNAL: sig.map(round2) };
}

function SAR(candles, p = {}) {
  const step = num(p.step, 0.02), max = num(p.max, 0.2);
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

function SuperTrend(candles, p = {}) {
  const n = ival(p.n, 10), mul = num(p.mul, 3);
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

function Ichimoku(candles, p = {}) {
  const na = ival(p.a, 9), nb = ival(p.b, 26), nc = ival(p.c, 52);
  const highs = nums(candles, 'high');
  const lows = nums(candles, 'low');
  const mid = (n) => highs.map((_, i) => {
    if (i < n - 1) return null;
    let h = -Infinity, l = Infinity;
    for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, highs[j]); l = Math.min(l, lows[j]); }
    return round2((h + l) / 2);
  });
  const tenkan = mid(na), kijun = mid(nb), spanB = mid(nc);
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

function BIAS(candles, p = {}) {
  const a = ival(p.a, 6), b = ival(p.b, 12);
  const closes = nums(candles, 'close');
  const ma6 = MA(closes, a), ma12 = MA(closes, b);
  return {
    ['BIAS' + a]: closes.map((v, i) => ma6[i] ? round2((v - ma6[i]) / ma6[i] * 100) : null),
    ['BIAS' + b]: closes.map((v, i) => ma12[i] ? round2((v - ma12[i]) / ma12[i] * 100) : null)
  };
}

function TSI(candles, p = {}) {
  const long = ival(p.long, 25), short = ival(p.short, 13);
  const closes = nums(candles, 'close');
  const ch = closes.map((v, i) => i === 0 ? 0 : v - closes[i - 1]);
  const e = EMA(EMA(ch, long), short);
  const abs = EMA(EMA(ch.map(Math.abs), long), short);
  return { TSI: e.map((v, i) => abs[i] === 0 ? 0 : round2(v / abs[i] * 100)) };
}

function UO(candles, p = {}) {
  const n1 = ival(p.a, 7), n2 = ival(p.b, 14), n3 = ival(p.c, 28);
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
  const a7 = avg(n1), a14 = avg(n2), a28 = avg(n3);
  return { UO: a7.map((v, i) => (v == null || a14[i] == null || a28[i] == null) ? null : round2(100 * (4 * v + 2 * a14[i] + a28[i]) / 7)) };
}

function Awesome(candles, p = {}) {
  const fast = ival(p.fast, 5), slow = ival(p.slow, 34);
  const med = candles.map(c => (c.high + c.low) / 2);
  const a5 = MA(med, fast), a34 = MA(med, slow);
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

function ATRPct(candles, p = {}) {
  const n = ival(p.n, 14), look = ival(p.look, 100);
  const atr = ATR(candles, n);
  return {
    ATRP: atr.map((v, i) => {
      if (v == null || i < 20) return null;
      const from = Math.max(0, i - look);
      let cnt = 0;
      for (let j = from; j <= i; j++) if (atr[j] != null && atr[j] <= v) cnt++;
      return round2(cnt / (i - from + 1) * 100);
    })
  };
}

function VolumeMA(candles, p = {}) {
  const a = ival(p.a, 5), b = ival(p.b, 10);
  const vols = nums(candles, 'volume');
  return { ['VMA' + a]: MA(vols, a).map(round2), ['VMA' + b]: MA(vols, b).map(round2), VOL: vols.map(round2) };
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

function VolRatio(candles, p = {}) {
  const n = ival(p.n, 5);
  const vols = nums(candles, 'volume');
  const ma5 = MA(vols, n);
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

// params: 后台可改的参数；keys(p) 决定线条名称与颜色
const REGISTRY = [
  { id: 'MA', name: 'MA 均线', type: 'overlay', desc: '简单移动均线（默认 5/10/20/30/60/120）', fn: MA_LINES,
    params: [
      { k: 'a', label: '周期1', def: 5 }, { k: 'b', label: '周期2', def: 10 }, { k: 'c', label: '周期3', def: 20 },
      { k: 'd', label: '周期4', def: 30 }, { k: 'e', label: '周期5', def: 60 }, { k: 'f', label: '周期6', def: 120 }
    ],
    keys: p => {
      const cols = [GOLD, BLUE, PURPLE, TEAL, ORANGE, GRAY];
      const seen = [];
      for (const [k, def] of MA_SLOTS) {
        const n = ival(p[k], def);
        if (seen.includes(n)) continue;
        seen.push(n);
      }
      return seen.map((n, i) => ({ k: 'MA' + n, n: 'MA' + n, c: cols[i] || GRAY }));
    } },
  { id: 'EXPMA', name: 'EXPMA 指数均线', type: 'overlay', desc: '指数均线（默认 12/26）', fn: EXPMA,
    params: [{ k: 'fast', label: '快线', def: 12 }, { k: 'slow', label: '慢线', def: 26 }],
    keys: p => [{ k: 'EMA' + p.fast, n: 'EMA' + p.fast, c: ORANGE }, { k: 'EMA' + p.slow, n: 'EMA' + p.slow, c: TEAL }] },
  { id: 'WMA', name: 'WMA 加权均线', type: 'overlay', desc: '加权均线（默认 10/30）', fn: WMA_LINES,
    params: [{ k: 'a', label: '短周期', def: 10 }, { k: 'b', label: '长周期', def: 30 }],
    keys: p => [{ k: 'WMA' + p.a, n: 'WMA' + p.a, c: GOLD }, { k: 'WMA' + p.b, n: 'WMA' + p.b, c: PURPLE }] },
  { id: 'HMA', name: 'HMA 赫尔均线', type: 'overlay', desc: 'Hull MA，跟随更紧', fn: HMA_LINE,
    params: [{ k: 'n', label: '周期', def: 9 }],
    keys: p => [{ k: 'HMA', n: 'HMA' + p.n, c: RED }] },
  { id: 'KAMA', name: 'KAMA 自适应均线', type: 'overlay', desc: 'Kaufman 自适应均线', fn: KAMA,
    params: [{ k: 'n', label: '效率周期', def: 10 }, { k: 'fast', label: '快', def: 2 }, { k: 'slow', label: '慢', def: 30 }],
    keys: () => [{ k: 'KAMA', n: 'KAMA', c: BLUE }] },
  { id: 'BOLL', name: 'BOLL 布林带', type: 'overlay', desc: '中轨 ± kσ', fn: BOLL,
    params: [{ k: 'n', label: '周期', def: 20 }, { k: 'k', label: '倍数', def: 2 }],
    keys: () => [{ k: 'UP', n: 'UP', c: GOLD }, { k: 'MID', n: 'MID', c: BLUE }, { k: 'LOW', n: 'LOW', c: GOLD }] },
  { id: 'STDCH', name: '标准差通道', type: 'overlay', desc: '收盘价 ± kσ，与 BOLL 同源', fn: STDCH,
    params: [{ k: 'n', label: '周期', def: 20 }, { k: 'k', label: '倍数', def: 2 }],
    keys: () => [{ k: 'UPPER', n: 'UP', c: PURPLE }, { k: 'MID', n: 'MID', c: GRAY }, { k: 'LOWER', n: 'LOW', c: PURPLE }] },
  { id: 'DONCH', name: '唐奇安通道', type: 'overlay', desc: 'N 日最高/最低通道', fn: (c, p) => Donchian(c, ival(p.n, 20)),
    params: [{ k: 'n', label: '周期', def: 20 }],
    keys: () => [{ k: 'UPPER', n: 'UP', c: RED }, { k: 'MID', n: 'MID', c: GRAY }, { k: 'LOWER', n: 'LOW', c: TEAL }] },
  { id: 'SAR', name: 'SAR 抛物线', type: 'overlay', desc: '转向点（默认 0.02/0.2）', fn: SAR,
    params: [{ k: 'step', label: '步长', def: 0.02, step: 0.01 }, { k: 'max', label: '极限', def: 0.2, step: 0.05 }],
    keys: () => [{ k: 'SAR', n: 'SAR', c: PURPLE, kind: 'dot' }] },
  { id: 'ST', name: 'SuperTrend', type: 'overlay', desc: 'ATR × 倍数 趋势线', fn: SuperTrend,
    params: [{ k: 'n', label: 'ATR 周期', def: 10 }, { k: 'mul', label: '倍数', def: 3, step: 0.5 }],
    keys: () => [{ k: 'ST', n: 'ST', c: RED }, { k: 'UPPER', n: 'UP', c: GRAY }, { k: 'LOWER', n: 'LOW', c: GRAY }] },
  { id: 'ICHIMOKU', name: 'Ichimoku 一目均衡', type: 'overlay', desc: '转换/基准/先行带', fn: Ichimoku,
    params: [{ k: 'a', label: '转换', def: 9 }, { k: 'b', label: '基准', def: 26 }, { k: 'c', label: '先行', def: 52 }],
    keys: () => [{ k: 'TENKAN', n: '转换', c: RED }, { k: 'KIJUN', n: '基准', c: BLUE }, { k: 'SPANA', n: '先A', c: TEAL }, { k: 'SPANB', n: '先B', c: ORANGE }] },
  { id: 'MACD', name: 'MACD', type: 'pane', zero: true, desc: '默认 12/26/9', fn: MACD,
    params: [{ k: 'fast', label: '快线', def: 12 }, { k: 'slow', label: '慢线', def: 26 }, { k: 'sig', label: '信号', def: 9 }],
    keys: () => [{ k: 'DIF', n: 'DIF', c: GOLD }, { k: 'DEA', n: 'DEA', c: BLUE }, { k: 'HIST', n: 'MACD', c: RED, kind: 'bar' }] },
  { id: 'KDJ', name: 'KDJ', type: 'pane', range: [0, 100], desc: '默认 9/3/3', fn: KDJ,
    params: [{ k: 'n', label: '周期', def: 9 }, { k: 's1', label: 'K 平滑', def: 3 }, { k: 's2', label: 'D 平滑', def: 3 }],
    keys: () => [{ k: 'K', n: 'K', c: GOLD }, { k: 'D', n: 'D', c: BLUE }, { k: 'J', n: 'J', c: PURPLE }] },
  { id: 'RSI', name: 'RSI 相对强弱', type: 'pane', range: [0, 100], desc: '默认 14 日', fn: (c, p) => RSI(c, ival(p.n, 14)),
    params: [{ k: 'n', label: '周期', def: 14 }],
    keys: p => [{ k: 'RSI', n: 'RSI' + p.n, c: RED }] },
  { id: 'MFI', name: 'MFI 资金流量（FMI）', type: 'pane', range: [0, 100], desc: '量价资金流', fn: (c, p) => MFI(c, ival(p.n, 14)),
    params: [{ k: 'n', label: '周期', def: 14 }],
    keys: p => [{ k: 'MFI', n: 'MFI' + p.n, c: PURPLE }] },
  { id: 'PPO', name: 'PPO', type: 'pane', zero: true, desc: '百分比化 MACD', fn: PPO,
    params: [{ k: 'fast', label: '快线', def: 12 }, { k: 'slow', label: '慢线', def: 26 }, { k: 'sig', label: '信号', def: 9 }],
    keys: () => [{ k: 'PPO', n: 'PPO', c: GOLD }, { k: 'SIGNAL', n: 'SIG', c: BLUE }, { k: 'HIST', n: '柱', c: RED, kind: 'bar' }] },
  { id: 'TRIX', name: 'TRIX 三重指数', type: 'pane', zero: true, desc: '三重平滑平滑率', fn: TRIX,
    params: [{ k: 'n', label: '周期', def: 12 }, { k: 'sig', label: '信号', def: 9 }],
    keys: () => [{ k: 'TRIX', n: 'TRIX', c: TEAL }, { k: 'SIGNAL', n: 'MA9', c: ORANGE }] },
  { id: 'AROON', name: 'Aroon 阿隆', type: 'pane', range: [0, 100], desc: '默认 25 日', fn: (c, p) => Aroon(c, ival(p.n, 25)),
    params: [{ k: 'n', label: '周期', def: 25 }],
    keys: () => [{ k: 'UP', n: 'UP', c: RED }, { k: 'DOWN', n: 'DOWN', c: TEAL }] },
  { id: 'VORTEX', name: 'Vortex 涡流', type: 'pane', zero: true, desc: 'VI+/VI−', fn: (c, p) => Vortex(c, ival(p.n, 14)),
    params: [{ k: 'n', label: '周期', def: 14 }],
    keys: () => [{ k: 'VIP', n: 'VI+', c: RED }, { k: 'VIM', n: 'VI−', c: TEAL }] },
  { id: 'WILLR', name: 'Williams %R', type: 'pane', range: [-100, 0], desc: '威廉指标', fn: (c, p) => Williams(c, ival(p.n, 14)),
    params: [{ k: 'n', label: '周期', def: 14 }],
    keys: () => [{ k: 'W%R', n: 'W%R', c: PURPLE }] },
  { id: 'CCI', name: 'CCI 顺势指标', type: 'pane', zero: true, desc: '顺势指标', fn: (c, p) => CCI(c, ival(p.n, 20)),
    params: [{ k: 'n', label: '周期', def: 20 }],
    keys: () => [{ k: 'CCI', n: 'CCI', c: ORANGE }] },
  { id: 'ROC', name: 'ROC 变动率', type: 'pane', zero: true, desc: '变动率', fn: (c, p) => ROC(c, ival(p.n, 12)),
    params: [{ k: 'n', label: '周期', def: 12 }],
    keys: () => [{ k: 'ROC', n: 'ROC', c: BLUE }] },
  { id: 'BIAS', name: 'BIAS 乖离率', type: 'pane', zero: true, desc: '默认 6/12', fn: BIAS,
    params: [{ k: 'a', label: '短周期', def: 6 }, { k: 'b', label: '长周期', def: 12 }],
    keys: p => [{ k: 'BIAS' + p.a, n: 'BIAS' + p.a, c: GOLD }, { k: 'BIAS' + p.b, n: 'BIAS' + p.b, c: PURPLE }] },
  { id: 'TSI', name: 'TSI 真实强弱', type: 'pane', zero: true, desc: '双平滑动量', fn: TSI,
    params: [{ k: 'long', label: '长', def: 25 }, { k: 'short', label: '短', def: 13 }],
    keys: () => [{ k: 'TSI', n: 'TSI', c: TEAL }] },
  { id: 'UO', name: 'Ultimate Oscillator', type: 'pane', range: [0, 100], desc: '默认 7/14/28', fn: UO,
    params: [{ k: 'a', label: '短', def: 7 }, { k: 'b', label: '中', def: 14 }, { k: 'c', label: '长', def: 28 }],
    keys: () => [{ k: 'UO', n: 'UO', c: ORANGE }] },
  { id: 'AO', name: 'Awesome Oscillator', type: 'pane', zero: true, desc: '中价差', fn: Awesome,
    params: [{ k: 'fast', label: '快', def: 5 }, { k: 'slow', label: '慢', def: 34 }],
    keys: () => [{ k: 'AO', n: 'AO', c: RED, kind: 'bar' }] },
  { id: 'FISHER', name: 'Fisher Transform', type: 'pane', zero: true, desc: '费雪变换', fn: (c, p) => Fisher(c, ival(p.n, 10)),
    params: [{ k: 'n', label: '周期', def: 10 }],
    keys: () => [{ k: 'FISHER', n: 'FISHER', c: PURPLE }] },
  { id: 'ATRP', name: 'ATR 分位', type: 'pane', range: [0, 100], desc: 'ATR 的历史分位', fn: ATRPct,
    params: [{ k: 'n', label: 'ATR 周期', def: 14 }, { k: 'look', label: '回看窗口', def: 100 }],
    keys: () => [{ k: 'ATRP', n: 'ATR%', c: BLUE }] },
  { id: 'VOLMA', name: '成交量 MA', type: 'pane', desc: '均量线', fn: VolumeMA,
    params: [{ k: 'a', label: '短', def: 5 }, { k: 'b', label: '长', def: 10 }],
    keys: p => [{ k: 'VMA' + p.a, n: 'VMA' + p.a, c: GOLD }, { k: 'VMA' + p.b, n: 'VMA' + p.b, c: BLUE }] },
  { id: 'OBV', name: 'OBV 能量潮', type: 'pane', zero: true, desc: '累计成交量', fn: (c) => OBV(c),
    params: [],
    keys: () => [{ k: 'OBV', n: 'OBV', c: TEAL }] },
  { id: 'VOLR', name: '量比', type: 'pane', desc: '当日量 / N 日均量', fn: VolRatio,
    params: [{ k: 'n', label: '均量周期', def: 5 }],
    keys: () => [{ k: 'RATIO', n: '量比', c: ORANGE }] }
];

const BY_ID = new Map(REGISTRY.map(r => [r.id, r]));

function shortName(name, id) {
  const s = String(name || id).replace(/（.*?）|\(.*?\)/g, '').trim();
  if (s === id) return id;
  const first = s.split(/\s+/)[0];
  if (first.length <= 6) return first;
  return s.slice(0, 6);
}

// 指标库配置：{ MACD:{enabled:true, params:{fast:12,...}}, ... }
function defaultsOf(def) {
  const p = {};
  for (const it of def.params || []) p[it.k] = it.def;
  return p;
}

function resolveParams(def, params) {
  const p = defaultsOf(def);
  for (const it of def.params || []) {
    const v = Number(params && params[it.k]);
    if (Number.isFinite(v) && v > 0) { p[it.k] = v; continue; }
    if (it.def !== undefined) p[it.k] = it.def;
  }
  return p;
}

function keysOf(def, p) {
  const raw = typeof def.keys === 'function' ? def.keys(p) : def.keys;
  return (raw || []).map(k => ({ k: k.k, n: k.n, c: k.c, kind: k.kind || 'line' }));
}

// 参数的可读写法：MACD(6,13,5) 这类，给后台和前端图例用
const PARAM_ORDER = {
  MA: p => [p.a, p.b, p.c, p.d, p.e, p.f], EXPMA: p => [p.fast, p.slow], WMA: p => [p.a, p.b],
  BOLL: p => [p.n, p.k], STDCH: p => [p.n, p.k], DONCH: p => [p.n],
  SAR: p => [p.step, p.max], ST: p => [p.n, p.mul], ICHIMOKU: p => [p.a, p.b, p.c],
  MACD: p => [p.fast, p.slow, p.sig], KDJ: p => [p.n, p.s1, p.s2], BIAS: p => [p.a, p.b],
  TSI: p => [p.long, p.short], UO: p => [p.a, p.b, p.c], AO: p => [p.fast, p.slow],
  ATRP: p => [p.n, p.look], VOLMA: p => [p.a, p.b], KAMA: p => [p.n, p.fast, p.slow],
  TRIX: p => [p.n, p.sig], PPO: p => [p.fast, p.slow, p.sig]
};

function paramText(id, p) {
  const def = BY_ID.get(String(id || '').toUpperCase());
  if (!def || !(def.params || []).length) return '';
  const pick = PARAM_ORDER[def.id];
  const arr = pick ? pick(p) : (def.params || []).map(it => p[it.k]);
  return '(' + arr.filter(v => v !== undefined).join(',') + ')';
}

function meta(id, params) {
  const r = BY_ID.get(String(id || '').toUpperCase());
  if (!r) return null;
  const p = resolveParams(r, params);
  return {
    id: r.id,
    name: r.name + paramText(r.id, p),
    short: shortName(r.name, r.id),
    type: r.type,
    desc: r.desc,
    params: p,
    keys: keysOf(r, p)
  };
}

// lib: 指标库配置（可空）；返回给后台的完整指标清单
function list(lib) {
  return REGISTRY.map(r => {
    const cur = (lib && lib[r.id]) || {};
    const p = resolveParams(r, cur.params);
    return {
      id: r.id,
      name: r.name + paramText(r.id, p),
      type: r.type,
      desc: r.desc,
      enabled: cur.enabled === undefined ? true : !!cur.enabled,
      params: (r.params || []).map(it => ({
        k: it.k, label: it.label, def: it.def, step: it.step || 1,
        value: p[it.k]
      }))
    };
  });
}

function libParams(lib, id) {
  const def = BY_ID.get(String(id || '').toUpperCase());
  if (!def) return {};
  return resolveParams(def, lib && lib[def.id] && lib[def.id].params);
}

// 指标预热：算「可见区间第一根」的准确值，前面至少要有多少根真实 K 线。
// 取所有参数之和（MACD 快慢+信号、ATRP 周期+回看、ICHIMOKU 9+26+52 等都能覆盖），
// 平滑类再乘 1.6 补齐 EMA 收敛，最少 30 根、最多 200 根。
// MA 是多条并行均线，取最长周期而不是求和，否则 5+10+20+30+60+120 会顶到上限。
function warmupBars(ids, lib) {
  const wanted = Array.isArray(ids) && ids.length ? ids : REGISTRY.map(r => r.id);
  let worst = 30;
  for (const raw of wanted) {
    const def = BY_ID.get(String(raw || '').toUpperCase());
    if (!def) continue;
    const p = libParams(lib, def.id);
    let sum = 0, max = 0;
    for (const k of Object.keys(p)) {
      const v = Number(p[k]);
      if (Number.isFinite(v) && v > 0) { sum += v; if (v > max) max = v; }
    }
    const need = def.id === 'MA'
      ? Math.ceil(Math.max(max + 5, 30))
      : Math.ceil(Math.max(sum * 1.6, 30));
    if (need > worst) worst = need;
  }
  return Math.min(200, worst);
}

// 计算指定指标，返回 { ID: {type, zero, range, keys, series, params} }
function computeFor(candles, ids, lib) {
  const out = {};
  const wanted = Array.isArray(ids) && ids.length ? ids : REGISTRY.map(r => r.id);
  for (const raw of wanted) {
    const id = String(raw || '').toUpperCase();
    const def = BY_ID.get(id);
    if (!def) continue;
    const p = resolveParams(def, lib && lib[id] && lib[id].params);
    let series;
    try { series = def.fn(candles, p); } catch (e) { continue; }
    out[id] = {
      id,
      type: def.type,
      zero: !!def.zero,
      range: def.range || null,
      params: p,
      keys: keysOf(def, p),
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
    ma30: ma.MA30, ma60: ma.MA60, ma120: ma.MA120,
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
    ma30: lastValue(all.ma30),
    ma60: lastValue(all.ma60),
    ma120: lastValue(all.ma120),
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
  computeAll, snapshot, computeFor, list, meta, tailSnapshot, REGISTRY, libParams, paramText, warmupBars
};
