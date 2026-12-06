const ind = require('D:/stock-god/server/src/indicators.js');
const candles = [];
let p = 10;
for (let i = 0; i < 260; i++) {
  p = Math.max(1, p * (1 + (Math.random() - 0.48) * 0.03));
  const o = p * (1 + (Math.random() - 0.5) * 0.01);
  const c = p;
  candles.push({ date: '2025-01-' + i, open: o, close: c, high: Math.max(o, c) * 1.01, low: Math.min(o, c) * 0.99, volume: 1000 + Math.random() * 500 });
}
const all = ind.list();
const res = ind.computeFor(candles, all.map(x => x.id));
let bad = [];
for (const id of Object.keys(res)) {
  for (const k of res[id].keys) {
    const arr = res[id].series[k.k];
    if (!Array.isArray(arr) || arr.length !== candles.length) bad.push(id + '.' + k.k);
    const v = ind.snapshot ? null : null;
  }
}
console.log('ids=', all.length, 'computed=', Object.keys(res).length, 'bad=', bad.join(',') || 'none');
for (const id of ['MACD','KDJ','RSI','BOLL','MFI','SAR','ICHIMOKU','UO','OBV']) {
  const keys = res[id].keys.map(k => k.k + '=' + (res[id].series[k.k].slice(-1)[0]));
  console.log(id, keys.join(' '));
}
