// 生成柔和的胜负音效（替代刺耳的方波提示音）
const fs = require('fs');
const path = require('path');

const RATE = 22050;

function wav(samples) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

// notes: [{f, start, dur, gain}]
function render(notes, total) {
  const n = Math.floor(RATE * total);
  const out = new Float32Array(n);
  for (const nt of notes) {
    const s0 = Math.floor(RATE * nt.start);
    const len = Math.floor(RATE * nt.dur);
    for (let i = 0; i < len; i++) {
      const t = i / RATE;
      const idx = s0 + i;
      if (idx >= n) break;
      // 柔和起音 + 指数衰减，加一点二次谐波让音色更像木琴/铃
      const env = Math.min(1, t / 0.012) * Math.exp(-t * 3.4);
      const ph = 2 * Math.PI * nt.f * t;
      const s = Math.sin(ph) * 0.82 + Math.sin(ph * 2) * 0.14 + Math.sin(ph * 3) * 0.04;
      out[idx] += s * env * (nt.gain || 0.28);
    }
  }
  // 结尾淡出，避免爆音
  const fade = Math.floor(RATE * 0.06);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[n - 1 - i] *= k;
    out[i] *= Math.min(1, i / 60 + 0.2);
  }
  return out;
}

const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880.0;
const A4 = 440.0, F4 = 349.23, D4 = 293.66, C4 = 261.63;

// 胜利：C-E-G-C 快速上行琶音，音量克制
const win = render([
  { f: C5, start: 0.00, dur: 0.42, gain: 0.24 },
  { f: E5, start: 0.09, dur: 0.42, gain: 0.22 },
  { f: G5, start: 0.18, dur: 0.50, gain: 0.22 },
  { f: C5 * 2, start: 0.28, dur: 0.55, gain: 0.18 }
], 1.05);

// 失败：A-F-D 缓慢下行，柔和不刺耳
const lose = render([
  { f: A4, start: 0.00, dur: 0.40, gain: 0.20 },
  { f: F4, start: 0.14, dur: 0.45, gain: 0.20 },
  { f: D4, start: 0.30, dur: 0.60, gain: 0.18 }
], 0.95);

const dir = path.join(__dirname, '..', 'douyin-game', 'assets');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'sfx-win.wav'), wav(win));
fs.writeFileSync(path.join(dir, 'sfx-lose.wav'), wav(lose));
console.log('win', fs.statSync(path.join(dir, 'sfx-win.wav')).size, 'lose', fs.statSync(path.join(dir, 'sfx-lose.wav')).size);
