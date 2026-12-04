/**
 * 牛熊闯关 · 抖音原生小游戏
 * 设计分辨率按手机逻辑像素绘制；真机 Canvas 用 dpr 放大。
 * 依赖：抖音小游戏基础库 tt.createCanvas / tt.login / tt.request / tt.onTouchStart
 */
const CONFIG = require('./config');

const canvas = tt.createCanvas();
const ctx = canvas.getContext('2d');
const sys = tt.getSystemInfoSync();

const C = {
  bg0: '#080c18', bg1: '#111a2f', card: '#11182b', card2: '#0d1424',
  line: '#24304a', text: '#e8eefc', muted: '#8a9ab8', dim: '#5f6f8d',
  red: '#ff4d5e', green: '#20c997', gold: '#f7c948', blue: '#6ea8ff',
  white: '#ffffff'
};

function getStorage(key, fallback) {
  try {
    const v = tt.getStorageSync(key);
    return v === '' || v === undefined || v === null ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function setStorage(key, value) {
  try { tt.setStorageSync(key, value); } catch (e) {}
}

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
function fmt(n, d) { return Number(n || 0).toFixed(d === undefined ? 2 : d); }

class Game {
  constructor() {
    this.W = sys.windowWidth || 375;
    this.H = sys.windowHeight || 667;
    this.dpr = clamp(sys.pixelRatio || 1, 1, 3);
    canvas.width = Math.round(this.W * this.dpr);
    canvas.height = Math.round(this.H * this.dpr);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.token = getStorage('nz_token', '');
    this.cfg = { gameName: CONFIG.GAME_NAME, announcement: '' };
    this.levels = [];
    this.level = null;
    this.levelIndex = 0;
    this.state = null;
    this.busy = true;
    this.loadingText = '正在进入市场…';
    this.error = '';
    this.result = null;
    this.log = '正在连接服务器…';
    this.hit = {};

    tt.onTouchStart(e => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      this.onTap(Number(t.clientX), Number(t.clientY));
    });

    this.boot();
  }

  // ---------- network ----------

  request(path, opts) {
    const o = opts || {};
    const method = o.method || 'GET';
    const data = o.data || {};
    const auth = o.auth !== false;
    return new Promise((resolve, reject) => {
      const header = { 'content-type': 'application/json' };
      if (auth && this.token) header.Authorization = 'Bearer ' + this.token;
      tt.request({
        url: CONFIG.API_BASE + path,
        method,
        data,
        header,
        dataType: 'json',
        success: res => {
          let body = res.data;
          if (typeof body === 'string') {
            try { body = JSON.parse(body); } catch (e) { body = {}; }
          }
          if (res.statusCode >= 200 && res.statusCode < 300) return resolve(body || {});
          const err = new Error((body && body.error) || ('HTTP ' + res.statusCode));
          err.status = res.statusCode;
          reject(err);
        },
        fail: err => reject(new Error((err && err.errMsg) || '网络请求失败'))
      });
    });
  }

  login() {
    return new Promise((resolve, reject) => {
      tt.login({
        success: res => {
          if (!res.code) return reject(new Error('tt.login 未返回 code'));
          resolve(res.code);
        },
        fail: err => reject(new Error((err && err.errMsg) || '抖音登录失败'))
      });
    }).then(code => this.request('/api/login', {
      method: 'POST',
      data: { code },
      auth: false
    })).then(r => {
      if (!r.token) throw new Error('服务端未返回 token');
      this.token = r.token;
      setStorage('nz_token', r.token);
    });
  }

  async boot() {
    this.busy = true;
    this.error = '';
    this.result = null;
    this.loadingText = '正在进入市场…';
    this.draw();
    try {
      await this.login();
      this.cfg = await this.request('/api/config', { auth: false });
      const list = await this.request('/api/levels');
      this.levels = list.levels || [];
      if (!this.levels.length) throw new Error('关卡库为空');
      const firstUnplayed = this.levels.find(l => !l.bestStars) || this.levels[0];
      this.levelIndex = Math.max(0, this.levels.findIndex(l => l.id === firstUnplayed.id));
      await this.startLevel(firstUnplayed.id);
    } catch (e) {
      this.error = e.message || '进入失败';
      this.busy = false;
      this.draw();
    }
  }

  async startLevel(levelId) {
    this.busy = true;
    this.result = null;
    this.state = null;
    this.log = '加载关卡…';
    this.draw();
    try {
      const r = await this.request('/api/run/start', {
        method: 'POST',
        data: { levelId }
      });
      this.level = r.level;
      this.state = {
        runId: r.runId,
        level: r.level,
        history: r.history || [],
        historyN: (r.history || []).length,
        visible: (r.history || []).concat(r.group || [r.candle]),
        group: r.group || [r.candle],
        frame: r.frame || 1,
        totalFrames: r.totalFrames || 5,
        stepBars: r.stepBars || [1, 1, 1, 1, 1],
        totalBars: r.totalBars || (r.group || []).length,
        portfolio: r.portfolio,
        result: null
      };
      this.levelIndex = Math.max(0, this.levels.findIndex(l => l.id === r.level.id));
      this.log = '第 1 跳：看这 ' + (r.group || []).length + ' 根 K 线，决定买、卖，还是跳过。';
      this.busy = false;
      this.draw();
    } catch (e) {
      this.error = e.message || '关卡加载失败';
      this.busy = false;
      this.draw();
    }
  }

  act(action) {
    if (this.busy || !this.state || this.result) return;
    this.busy = true;
    const frame = this.state.frame;
    this.request('/api/run/step', {
      method: 'POST',
      data: { runId: this.state.runId, frame, action }
    }).then(r => {
      if (r.done) {
        this.result = r.result;
        this.state.result = r.result;
        this.state.visible = this.state.history.concat(r.result.play || []);
        this.state.portfolio = { equity: r.result.equity, returnPct: r.result.returnPct, shares: 0, price: 0 };
        this.state.frame = this.state.totalFrames;
        this.log = '本局结束。';
      } else {
        this.state.frame = r.frame;
        this.state.portfolio = r.portfolio;
        const group = r.group || (r.candle ? [r.candle] : []);
        if (group.length) this.state.visible = this.state.visible.concat(group);
        const name = { buy: '买入', sell: '卖出', skip: '跳过' }[action] || action;
        const last = this.state.visible[this.state.visible.length - 1];
        this.log = '第 ' + (r.frame - 1) + ' 跳：' + name + ' @ ' + fmt(last.close) +
          '，总资产 ' + fmt(r.portfolio.equity);
      }
    }).catch(e => {
      this.log = '操作失败：' + (e.message || '未知错误');
    }).then(() => {
      this.busy = false;
      this.draw();
    });
  }

  // ---------- drawing helpers ----------

  roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  fillRound(x, y, w, h, r, color) {
    ctx.fillStyle = color;
    this.roundRect(x, y, w, h, r);
    ctx.fill();
  }

  strokeRound(x, y, w, h, r, color, lineWidth) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth || 1;
    this.roundRect(x, y, w, h, r);
    ctx.stroke();
  }

  text(str, x, y, size, color, align, weight) {
    ctx.fillStyle = color || C.text;
    ctx.font = (weight || 'normal') + ' ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(str), x, y);
  }

  wrap(str, maxWidth, size) {
    const chars = Array.from(String(str || ''));
    const lines = [];
    let line = '';
    ctx.font = 'normal ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    for (const ch of chars) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  draw() {
    const W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#17213a');
    g.addColorStop(0.45, C.bg0);
    g.addColorStop(1, '#070a13');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    this.hit = {};
    this.drawHeader();

    let y = 58;
    if (this.cfg.announcement) {
      const lines = this.wrap(this.cfg.announcement, W - 54, 12).slice(0, 2);
      const h = lines.length * 17 + 14;
      this.fillRound(14, y, W - 28, h, 10, '#1b2033');
      this.strokeRound(14, y, W - 28, h, 10, '#2b3552');
      lines.forEach((l, i) => this.text(l, 26, y + 7 + i * 17, 12, '#c7d3ea'));
      y += h + 9;
    }

    this.drawLevel(y);
    y += 48;

    const chartH = Math.min(290, Math.max(220, H * 0.35));
    this.drawChart(14, y, W - 28, chartH);
    y += chartH + 8;
    this.drawDots(y);
    y += 25;

    this.drawStats(y);
    y += 51;
    this.drawControls(y);
    y += 55;

    const logY = Math.min(y, H - 96);
    this.drawLog(logY);
    this.text('历史形态训练，仅供娱乐，不构成投资建议。', W / 2, H - 22, 10, C.dim, 'center');

    if (this.result) this.drawResult();
    if (this.error) this.drawError();
    if (this.busy && !this.state && !this.error) this.drawLoading();
  }

  drawHeader() {
    const W = this.W;
    this.fillRound(14, 12, 34, 34, 10, '#202b49');
    this.strokeRound(14, 12, 34, 34, 10, '#34456b');
    this.text('🐻', 22, 18, 18, C.white);
    this.text(CONFIG.GAME_NAME, 56, 13, 19, C.text, 'left', 'bold');
    this.text('看历史 K 线 · 做 ' + (this.state ? this.state.totalFrames : 5) + ' 跳决策', 56, 36, 11, C.muted);
    const label = this.cfg.maintenance ? '维护中' : '抖音版';
    const pw = 46;
    this.fillRound(W - 14 - pw, 19, pw, 22, 11, '#16203a');
    this.strokeRound(W - 14 - pw, 19, pw, 22, 11, '#33456e');
    this.text(label, W - 14 - pw / 2, 24, 10, '#9fb3ff', 'center');
  }

  drawLevel(y) {
    const W = this.W;
    const lv = this.state && this.state.level ? this.state.level : (this.levels[this.levelIndex] || null);
    const name = lv ? (lv.name || '') : '加载中';
    const pattern = lv ? (lv.pattern || '') : '';
    this.text('第 ' + (this.levelIndex + 1) + ' 关 · ' + name, 15, y, 17, C.text, 'left', 'bold');
    const tag = pattern.split('·')[0].trim() || '形态';
    const tw = Math.min(92, Math.max(42, tag.length * 12 + 12));
    this.fillRound(W - 15 - tw, y + 1, tw, 20, 6, '#151d31');
    this.strokeRound(W - 15 - tw, y + 1, tw, 20, 6, '#2a3754');
    this.text(tag, W - 15 - tw / 2, y + 5, 10, '#9fb0cf', 'center');
    const meta = this.state
      ? (pattern + ' ｜ 背景 ' + this.state.historyN + ' 根 + 决策 ' + this.state.totalFrames + ' 跳')
      : '正在准备历史行情';
    this.text(meta, 15, y + 27, 10, C.muted);
  }

  drawChart(x, y, w, h) {
    this.fillRound(x, y, w, h, 13, '#0c1322');
    this.strokeRound(x, y, w, h, 13, C.line);
    const cs = this.state ? this.state.visible : [];
    if (!cs.length) {
      this.text('行情加载中…', x + w / 2, y + h / 2 - 8, 12, C.muted, 'center');
      return;
    }
    const n = cs.length;
    const padL = 42, padR = 9, padT = 9, padB = 43;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    let hi = -Infinity, lo = Infinity, vmax = 0;
    for (const c of cs) {
      hi = Math.max(hi, c.high); lo = Math.min(lo, c.low); vmax = Math.max(vmax, c.volume || 0);
    }
    const span = Math.max(0.01, hi - lo);
    hi += span * 0.06; lo -= span * 0.06;
    const py = v => y + padT + (hi - v) / (hi - lo) * ph;
    const px = i => x + padL + (n <= 1 ? pw / 2 : i / (n - 1) * pw);

    ctx.font = '10px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      const yy = py(v);
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + padL, yy); ctx.lineTo(x + w - padR, yy); ctx.stroke();
      ctx.fillStyle = 'rgba(160,178,210,.55)';
      ctx.fillText(v.toFixed(1), x + padL - 6, yy);
    }
    ctx.textAlign = 'left';

    const volTop = y + h - padB + 8;
    ctx.strokeStyle = 'rgba(255,255,255,.08)';
    ctx.beginPath(); ctx.moveTo(x + padL, volTop); ctx.lineTo(x + w - padR, volTop); ctx.stroke();

    const cw = Math.max(2, Math.min(8, pw / Math.max(1, n) * 0.58));
    const histN = this.state.historyN || 0;
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      const up = c.close >= c.open;
      const isHist = i < histN;
      const isLast = i === n - 1;
      const col = up ? C.red : C.green;
      ctx.globalAlpha = isHist ? 0.36 : 1;
      const cx = px(i);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, py(c.high)); ctx.lineTo(cx, py(c.low)); ctx.stroke();
      const top = py(Math.max(c.open, c.close));
      const bot = py(Math.min(c.open, c.close));
      ctx.fillStyle = col;
      ctx.fillRect(cx - cw / 2, top, cw, Math.max(1.5, bot - top));
      if (isLast && !isHist) {
        ctx.strokeStyle = 'rgba(247,201,72,.9)';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(cx - cw / 2 - 2, top - 2, cw + 4, Math.max(4, bot - top + 4));
      }
      const vh = vmax ? (c.volume / vmax) * 22 : 0;
      ctx.fillStyle = up ? 'rgba(255,77,94,.45)' : 'rgba(32,201,151,.45)';
      ctx.fillRect(cx - cw / 2, volTop - vh, cw, vh);
    }
    ctx.globalAlpha = 1;

    // 用虚线标出每一跳的边界，方便看出“这一跳包含几根 K 线”。
    const bars = (this.state && this.state.stepBars) || [];
    let stop = histN;
    for (let i = 0; i < bars.length; i++) {
      stop += bars[i];
      if (stop >= n) break;
      const bx = px(stop - 1) + 4;
      ctx.strokeStyle = 'rgba(247,201,72,.22)';
      ctx.setLineDash && ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(bx, y + padT); ctx.lineTo(bx, y + h - padB); ctx.stroke();
      ctx.setLineDash && ctx.setLineDash([]);
    }

    const closes = cs.map(c => c.close);
    function ma(period) {
      const out = [];
      let sum = 0;
      for (let i = 0; i < closes.length; i++) {
        sum += closes[i];
        if (i >= period) sum -= closes[i - period];
        out.push(i >= period - 1 ? sum / period : null);
      }
      return out;
    }
    function ema(period) {
      const k = 2 / (period + 1);
      let prev = closes[0];
      return closes.map((v, i) => {
        prev = i === 0 ? v : v * k + prev * (1 - k);
        return prev;
      });
    }
    function line(vals, color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = py(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    const inds = (this.state && this.state.level && this.state.level.indicators) || ['MA', 'VOL'];
    const legend = [];
    if (inds.includes('MA')) {
      line(ma(5), 'rgba(247,201,72,.85)');
      line(ma(10), 'rgba(110,168,255,.7)');
      line(ma(20), 'rgba(190,120,255,.62)');
      legend.push(['MA5', 'rgba(247,201,72,.9)'], ['MA10', 'rgba(110,168,255,.85)'], ['MA20', 'rgba(190,120,255,.8)']);
    }
    if (inds.includes('EXPMA')) {
      line(ema(12), 'rgba(255,160,80,.8)');
      line(ema(26), 'rgba(120,220,220,.75)');
      legend.push(['EMA12', 'rgba(255,160,80,.9)'], ['EMA26', 'rgba(120,220,220,.85)']);
    }

    ctx.fillStyle = 'rgba(150,168,198,.66)';
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(cs[0].date, x + padL, y + h - 14);
    ctx.textAlign = 'right';
    ctx.fillText(cs[n - 1].date, x + w - padR, y + h - 14);

    ctx.textAlign = 'left';
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    let lx = x + padL + 2;
    legend.forEach(([label, color]) => {
      ctx.fillStyle = color;
      ctx.fillText(label, lx, y + 5);
      lx += label.length * 6 + 8;
    });
  }

  drawDots(y) {
    const total = this.state ? this.state.totalFrames : 5;
    const frame = this.state ? this.state.frame : 1;
    const W = this.W;
    const startX = 14 + 30;
    this.text('决策', 15, y + 5, 10, C.muted);
    for (let i = 1; i <= total; i++) {
      const x = startX + (i - 1) * 27;
      const cls = i < frame ? { bg: '#1a2440', line: '#3c4e74', fg: '#dfe9ff' }
        : i === frame ? { bg: C.gold, line: C.gold, fg: '#0b1020' }
        : { bg: '#11182a', line: '#2a3752', fg: '#7586a6' };
      this.fillRound(x, y, 22, 20, 6, cls.bg);
      this.strokeRound(x, y, 22, 20, 6, cls.line);
      this.text(i, x + 11, y + 4, 10, cls.fg, 'center', i === frame ? 'bold' : 'normal');
    }
    this.text(frame + ' / ' + total, W - 15, y + 5, 10, C.muted, 'right');
  }

  drawStats(y) {
    const W = this.W;
    const gap = 7;
    const sw = (W - 28 - gap * 2) / 3;
    const p = this.state ? this.state.portfolio : { equity: 100, returnPct: 0, shares: 0 };
    const items = [
      { k: '总资产', v: fmt(p.equity), c: C.text },
      { k: '浮动收益', v: (p.returnPct >= 0 ? '+' : '') + fmt(p.returnPct) + '%', c: p.returnPct >= 0 ? C.red : C.green },
      { k: '持仓', v: p.shares > 0 ? '持股' : '空仓', c: p.shares > 0 ? C.gold : C.muted }
    ];
    items.forEach((it, i) => {
      const x = 14 + i * (sw + gap);
      this.fillRound(x, y, sw, 44, 10, C.card);
      this.strokeRound(x, y, sw, 44, 10, C.line);
      this.text(it.k, x + 9, y + 7, 9, C.muted);
      this.text(it.v, x + 9, y + 20, 15, it.c, 'left', 'bold');
    });
  }

  button(x, y, w, h, label, bg, disabled, id) {
    this.fillRound(x, y, w, h, 11, bg);
    if (!disabled) this.hit[id] = { x, y, w, h };
    this.text(label, x + w / 2, y + 13, 15, disabled ? 'rgba(255,255,255,.45)' : C.white, 'center', 'bold');
  }

  drawControls(y) {
    const W = this.W;
    const gap = 8;
    const bw = (W - 28 - gap * 2) / 3;
    const p = this.state ? this.state.portfolio : { shares: 0 };
    const holding = p.shares > 0;
    this.button(14, y, bw, 43, '买入', '#e33b52', this.busy || holding || !!this.result, 'buy');
    this.button(14 + bw + gap, y, bw, 43, '卖出', '#1cc39a', this.busy || !holding || !!this.result, 'sell');
    this.button(14 + (bw + gap) * 2, y, bw, 43, '跳过', '#29344e', this.busy || !!this.result, 'skip');
  }

  drawLog(y) {
    const W = this.W;
    this.fillRound(14, y, W - 28, 44, 10, C.card2);
    this.strokeRound(14, y, W - 28, 44, 10, '#1e2942');
    const lines = this.wrap(this.log, W - 55, 11).slice(0, 2);
    lines.forEach((l, i) => this.text(l, 25, y + 8 + i * 16, 11, '#a9b9d4'));
  }

  drawLoading() {
    const W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(8,12,24,.78)';
    ctx.fillRect(0, 0, W, H);
    this.text(this.loadingText, W / 2, H / 2 - 18, 13, '#9fb0cf', 'center');
    this.fillRound(W / 2 - 30, H / 2 + 8, 60, 5, 3, '#1f2a44');
    this.fillRound(W / 2 - 22, H / 2 + 8, 24, 5, 3, C.gold);
  }

  drawResult() {
    const W = this.W, H = this.H;
    const r = this.result;
    ctx.fillStyle = 'rgba(5,8,16,.82)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 36, 350);
    const ch = 388;
    const x = (W - cw) / 2, y = Math.max(30, (H - ch) / 2);
    const g = ctx.createLinearGradient(0, y, 0, y + ch);
    g.addColorStop(0, '#141e35'); g.addColorStop(1, '#0d1424');
    ctx.fillStyle = g;
    this.roundRect(x, y, cw, ch, 18); ctx.fill();
    this.strokeRound(x, y, cw, ch, 18, '#2d3d60', 1);

    this.text('本局结算', W / 2, y + 20, 20, C.text, 'center', 'bold');
    this.text('第 ' + (this.levelIndex + 1) + ' 关 · ' + (r.levelName || '') + ' · ' + (r.pattern || ''), W / 2, y + 47, 11, C.muted, 'center');

    const stars = '★'.repeat(r.stars) + '☆'.repeat(Math.max(0, 5 - r.stars));
    this.text(stars, W / 2, y + 72, 28, C.gold, 'center');
    this.text('本关理论最大 +' + fmt(r.maxReturnPct) + '%', W / 2, y + 118, 11, C.muted, 'center');

    const boxW = (cw - 54) / 2;
    const bx1 = x + 18, bx2 = x + 18 + boxW + 18;
    this.fillRound(bx1, y + 142, boxW, 58, 10, '#101a2d');
    this.strokeRound(bx1, y + 142, boxW, 58, 10, '#263451');
    this.fillRound(bx2, y + 142, boxW, 58, 10, '#101a2d');
    this.strokeRound(bx2, y + 142, boxW, 58, 10, '#263451');
    this.text('你的收益', bx1 + boxW / 2, y + 151, 10, C.muted, 'center');
    this.text((r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%', bx1 + boxW / 2, y + 168, 20, r.returnPct >= 0 ? C.red : C.green, 'center', 'bold');
    this.text('本关理论最大', bx2 + boxW / 2, y + 151, 10, C.muted, 'center');
    this.text('+' + fmt(r.maxReturnPct) + '%', bx2 + boxW / 2, y + 168, 20, C.gold, 'center', 'bold');

    const note = r.forcedClose
      ? '结束时仍持股，按最后一根 K 线收盘价强制结算。理论最大是“最低点买、最高点卖”的上限，不是收益承诺。'
      : '已按你的最后一次卖出结算。理论最大是“最低点买、最高点卖”的上限，不是收益承诺。';
    this.wrap(note, cw - 36, 11).slice(0, 3).forEach((l, i) =>
      this.text(l, x + 18, y + 212 + i * 16, 11, '#91a2c0'));

    this.fillRound(x + 18, y + 285, (cw - 50) / 2, 43, 11, '#1b2438');
    this.strokeRound(x + 18, y + 285, (cw - 50) / 2, 43, 11, '#35486f');
    this.hit.again = { x: x + 18, y: y + 285, w: (cw - 50) / 2, h: 43 };
    this.text('再玩本关', x + 18 + (cw - 50) / 4, y + 298, 14, '#dbe4f5', 'center', 'bold');

    this.fillRound(x + 32 + (cw - 50) / 2, y + 285, (cw - 50) / 2, 43, 11, C.gold);
    this.hit.next = { x: x + 32 + (cw - 50) / 2, y: y + 285, w: (cw - 50) / 2, h: 43 };
    const nextLabel = this.levelIndex + 1 < this.levels.length ? '下一关' : '回到第 1 关';
    this.text(nextLabel, x + 32 + (cw - 50) / 2 + (cw - 50) / 4, y + 298, 14, '#1a1400', 'center', 'bold');

    this.text('本局收益只用于娱乐计分', W / 2, y + 352, 10, C.dim, 'center');
  }

  drawError() {
    const W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(8,12,24,.86)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 40, 330);
    const ch = 210;
    const x = (W - cw) / 2, y = (H - ch) / 2;
    this.fillRound(x, y, cw, ch, 16, '#141e35');
    this.strokeRound(x, y, cw, ch, 16, '#2d3d60');
    this.text('进入失败', W / 2, y + 18, 18, C.text, 'center', 'bold');
    this.wrap(this.error, cw - 36, 11).slice(0, 4).forEach((l, i) =>
      this.text(l, x + 18, y + 52 + i * 16, 11, '#ffb3ba'));
    this.fillRound(x + 18, y + 135, cw - 36, 40, 10, C.gold);
    this.hit.retry = { x: x + 18, y: y + 135, w: cw - 36, h: 40 };
    this.text('重新进入', W / 2, y + 146, 14, '#1a1400', 'center', 'bold');
    this.text('检查服务地址 / 网络 / 登录配置', W / 2, y + 183, 9, C.dim, 'center');
  }

  drawErrorToastOnly() {
    this.text(this.error, 15, this.H - 65, 10, '#ffb3ba');
  }

  // ---------- input ----------

  onTap(x, y) {
    if (this.error) {
      if (this.inside(this.hit.retry, x, y)) this.boot();
      return;
    }
    if (this.result) {
      if (this.inside(this.hit.again, x, y)) {
        this.startLevel(this.state.level.id);
      } else if (this.inside(this.hit.next, x, y)) {
        const nextIndex = (this.levelIndex + 1) % this.levels.length;
        this.startLevel(this.levels[nextIndex].id);
      }
      return;
    }
    if (this.busy || !this.state) return;
    if (this.inside(this.hit.buy, x, y)) return this.act('buy');
    if (this.inside(this.hit.sell, x, y)) return this.act('sell');
    if (this.inside(this.hit.skip, x, y)) return this.act('skip');
  }

  inside(r, x, y) {
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }
}

const game = new Game();
if (typeof GameGlobal !== 'undefined') GameGlobal.__game = game;
