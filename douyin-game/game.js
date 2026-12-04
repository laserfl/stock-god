/**
 * 牛熊闯关 · 抖音原生小游戏
 * 设计分辨率按手机逻辑像素绘制；真机 Canvas 用 dpr 放大。
 * 依赖：抖音小游戏基础库 tt.createCanvas / tt.login / tt.request / tt.onTouchStart
 */
const CONFIG = require('./config');
const IND = require('./indicators');

const canvas = tt.createCanvas();
const ctx = canvas.getContext('2d');
const sys = tt.getSystemInfoSync();

// 侧边栏复访：必须在 game.js 运行阶段同步监听 onShow。
const SIDEBAR_SCENES = ['021036', '101036', '181036', '261036'];
let game = null;
let latestShow = null;

function isSidebarLaunch(op) {
  if (!op) return false;
  if (op.location === 'sidebar_card') return true;
  return SIDEBAR_SCENES.indexOf(String(op.scene || '')) >= 0;
}

// 独立成顶层函数，确保审核预检能直接识别 tt.navigateToScene 调用。
function navigateToSidebarScene(onFail) {
  tt.navigateToScene({ scene: 'sidebar', success: function () {}, fail: onFail });
}

tt.onShow(op => {
  latestShow = op || {};
  if (game && game.onAppShow) game.onAppShow(latestShow);
});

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
function localDayKey() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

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
    this.sidebar = {
      available: false,
      checked: false,
      fromSidebar: false,
      show: false,
      busy: false,
      claimed: getStorage('nz_sidebar_claim_day', '') === localDayKey(),
      claimDay: getStorage('nz_sidebar_claim_day', ''),
      msg: ''
    };

    tt.onTouchStart(e => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      this.onTap(Number(t.clientX), Number(t.clientY));
    });

    if (latestShow) this.onAppShow(latestShow);
    this.checkSidebar();
    this.boot();
  }

  // ---------- 侧边栏复访（平台必接） ----------

  checkSidebar() {
    if (typeof tt.checkScene !== 'function') {
      this.sidebar.checked = true;
      return;
    }
    try {
      tt.checkScene({
        scene: 'sidebar',
        success: res => {
          this.sidebar.checked = true;
          this.sidebar.available = !!(res && res.isExist);
          if (this.sidebar.fromSidebar && this.sidebar.available && !this.sidebar.claimed) {
            this.sidebar.show = true;
          }
          this.draw();
        },
        fail: () => {
          this.sidebar.checked = true;
          this.sidebar.available = false;
          this.draw();
        }
      });
    } catch (e) {
      this.sidebar.checked = true;
      this.sidebar.available = false;
    }
  }

  onAppShow(op) {
    this.sidebar.fromSidebar = isSidebarLaunch(op);
    this.sidebar.msg = '';
    if (this.sidebar.fromSidebar && this.sidebar.available && !this.sidebar.claimed) {
      this.sidebar.show = true;
    }
    if (this.state) this.draw();
  }

  openSidebar() {
    this.sidebar.msg = '';
    this.sidebar.show = true;
    this.draw();
  }

  goSidebar() {
    this.sidebar.show = false;
    this.sidebar.msg = '';
    this.draw();
    if (typeof tt.navigateToScene !== 'function') {
      this.sidebar.msg = '当前版本不支持侧边栏，请升级抖音';
      this.sidebar.show = true;
      this.draw();
      return;
    }
    try {
      navigateToSidebarScene(() => {
        this.sidebar.msg = '跳转失败，请从抖音首页侧边栏进入';
        this.sidebar.show = true;
        this.draw();
      });
    } catch (e) {
      this.sidebar.msg = '跳转失败，请从抖音首页侧边栏进入';
      this.sidebar.show = true;
      this.draw();
    }
  }

  claimSidebar() {
    if (this.sidebar.busy || this.sidebar.claimed) return;
    if (!this.sidebar.fromSidebar) return this.goSidebar();
    this.sidebar.busy = true;
    this.sidebar.msg = '正在领取…';
    this.draw();
    this.request('/api/sidebar/reward', { method: 'POST' }).then(r => {
      this.sidebar.busy = false;
      this.sidebar.claimed = true;
      this.sidebar.claimDay = localDayKey();
      setStorage('nz_sidebar_claim_day', this.sidebar.claimDay);
      if (this.state && r.items) this.state.items = r.items;
      this.sidebar.msg = r.already ? '今天已经领过了，明天再来' : '已领取提示道具 ×1';
      this.sidebar.show = true;
      this.draw();
    }).catch(e => {
      this.sidebar.busy = false;
      this.sidebar.msg = (e && e.message) || '领取失败，请稍后再试';
      this.sidebar.show = true;
      this.draw();
    });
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
        hints: r.hints === undefined ? 1 : r.hints,
        items: r.items || { hint: 1, undo: 1, replay: 1 },
        unlocked: r.unlocked || [],
        activeIndicator: '',
        optional: (r.level && r.level.indicators) || [],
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

  unlockIndicator(name) {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!(st.optional || []).includes(name)) return;
    if (st.unlocked.includes(name)) {
      st.activeIndicator = name;
      this.log = '已切换指标：' + name;
      this.draw();
      return;
    }
    this.busy = true;
    this.log = '正在解锁 ' + name + '…';
    this.draw();
    this.request('/api/run/hint', {
      method: 'POST',
      data: { runId: st.runId, indicator: name }
    }).then(r => {
      st.hints = r.hints;
      st.items = r.items || st.items;
      st.unlocked = r.unlocked || st.unlocked.concat(name);
      st.activeIndicator = name;
      this.log = (r.source === 'free' ? '用掉本局免费提示，' : '消耗 1 个提示道具，') + '解锁 ' + name + '。';
    }).catch(e => {
      this.log = e.status === 409 ? '提示次数和提示道具都不足。' : ('解锁失败：' + (e.message || '未知错误'));
    }).then(() => {
      this.busy = false;
      this.draw();
    });
  }

  undoAction() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    this.busy = true;
    this.log = '正在反悔…';
    this.draw();
    this.request('/api/run/undo', {
      method: 'POST',
      data: { runId: st.runId }
    }).then(r => {
      st.frame = r.frame;
      st.visible = st.history.concat(r.visiblePlay || []);
      st.portfolio = r.portfolio;
      st.hints = r.hints;
      st.unlocked = r.unlocked || st.unlocked;
      st.items = r.items || st.items;
      this.log = '已反悔，回到第 ' + r.frame + ' 跳。';
    }).catch(e => {
      this.log = e.status === 409 ? (e.message || '反悔道具不足') : ('反悔失败：' + (e.message || '未知错误'));
    }).then(() => {
      this.busy = false;
      this.draw();
    });
  }

  replayLevel() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!st.items || st.items.replay <= 0) {
      this.log = '重演道具不足，后续可通过看广告获取。';
      this.draw();
      return;
    }
    this.busy = true;
    this.log = '正在重演本关…';
    this.draw();
    this.request('/api/run/item', {
      method: 'POST',
      data: { runId: st.runId, item: 'replay' }
    }).then(() => {
      this.startLevel(st.level.id);
    }).catch(e => {
      this.log = e.status === 409 ? (e.message || '重演道具不足') : ('重演失败：' + (e.message || '未知错误'));
      this.busy = false;
      this.draw();
    });
  }

  useHintItem() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    const locked = (st.optional || []).filter(name => !st.unlocked.includes(name));
    if (!locked.length) {
      this.log = '可选指标都已解锁。';
      this.draw();
      return;
    }
    this.unlockIndicator(locked[0]);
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

    const chartH = Math.min(330, Math.max(230, H - 96 - y - 167));
    this.drawChartPro(14, y, W - 28, chartH);
    this.drawActionPad(14, y, W - 28, chartH);
    y += chartH + 4;
    this.drawIndicatorBar(y);
    y += 38;
    this.drawDots(y);
    y += 22;

    this.drawStats(y);
    y += 49;
    this.drawItemDock(y);
    y += 54;

    const logY = Math.min(y, H - 96);
    this.drawLog(logY);
    this.text('历史形态训练，仅供娱乐，不构成投资建议。', W / 2, H - 22, 10, C.dim, 'center');

    if (this.result) this.drawResult();
    if (this.error) this.drawError();
    if (this.busy && !this.state && !this.error) this.drawLoading();
    if (this.sidebar && this.sidebar.show) this.drawSidebar();
  }

  drawHeader() {
    const W = this.W;
    this.fillRound(14, 12, 34, 34, 10, '#202b49');
    this.strokeRound(14, 12, 34, 34, 10, '#34456b');
    this.text('🐻', 22, 18, 18, C.white);
    this.text(CONFIG.GAME_NAME, 56, 13, 19, C.text, 'left', 'bold');
    this.text('看历史 K 线 · 做 ' + (this.state ? this.state.totalFrames : 5) + ' 跳决策', 56, 36, 11, C.muted);
    const hints = this.state ? this.state.hints : 1;
    const label = this.cfg.maintenance ? '维护中' : ('提示 ' + hints);
    const pw = 52;
    this.fillRound(W - 14 - pw, 18, pw, 23, 11, '#16203a');
    this.strokeRound(W - 14 - pw, 18, pw, 23, 11, '#33456e');
    this.text(label, W - 14 - pw / 2, 24, 10, '#9fb3ff', 'center', 'bold');

    if (this.sidebar && this.sidebar.available) {
      const bw = 64;
      const bx = W - 14 - pw - 8 - bw;
      const active = this.sidebar.fromSidebar && !this.sidebar.claimed;
      this.fillRound(bx, 18, bw, 23, 11, active ? '#4a3608' : '#1a2438');
      this.strokeRound(bx, 18, bw, 23, 11, active ? '#f7c948' : '#33456e');
      this.text(this.sidebar.claimed ? '已领取' : (active ? '领奖励' : '入口有奖'), bx + bw / 2, 24, 10, active ? C.gold : '#9fb3ff', 'center', 'bold');
      this.hit.sidebar = { x: bx, y: 18, w: bw, h: 23 };
    }
  }

  drawLevel(y) {
    const W = this.W;
    const lv = this.state && this.state.level ? this.state.level : (this.levels[this.levelIndex] || null);
    const name = lv ? (lv.name || '') : '加载中';
    this.text('第 ' + (this.levelIndex + 1) + ' 关 · ' + name, 15, y, 17, C.text, 'left', 'bold');
    const meta = this.state
      ? ('默认展示 ' + this.state.historyN + ' 根 · 决策 ' + this.state.totalFrames + ' 跳')
      : '正在准备历史行情';
    this.text(meta, 15, y + 27, 10, C.muted);
  }

  // ---------- 新版图表：3D K 线 + 指标副图 + 成交量 ----------

  drawChartPro(x, y, w, h) {
    this.fillRound(x, y, w, h, 13, '#0b1220');
    this.strokeRound(x, y, w, h, 13, '#22304c');
    const cs = this.state ? this.state.visible : [];
    if (!cs.length) {
      this.text('行情加载中…', x + w / 2, y + h / 2 - 8, 12, C.muted, 'center');
      return;
    }
    const n = cs.length;
    const histN = this.state.historyN || 0;
    const active = this.state.activeIndicator || '';
    const hasPane = ['MACD', 'KDJ', 'RSI'].includes(active);
    const topH = 20, volH = 46, paneH = 54, gap = 4, paneFoot = 6;
    const volTop = y + h - 12 - volH;
    const mainTop = y + topH;
    const mainH = volTop - (hasPane ? paneH + gap + paneFoot : gap) - mainTop;
    const mainBot = mainTop + mainH;
    this.chartMainBottom = mainBot;
    const paneTop = mainBot + gap;
    const padL = 40, padR = 8;
    const pw = w - padL - padR;
    const all = IND.computeAll(cs);

    let hi = -Infinity, lo = Infinity, vmax = 0;
    for (const c of cs) {
      hi = Math.max(hi, c.high); lo = Math.min(lo, c.low);
      vmax = Math.max(vmax, c.volume || 0);
    }
    if (active === 'BOLL') {
      for (const v of all.boll.up.concat(all.boll.low)) {
        if (v == null) continue;
        hi = Math.max(hi, v); lo = Math.min(lo, v);
      }
    }
    const span = Math.max(0.01, hi - lo);
    hi += span * 0.07; lo -= span * 0.07;
    const py = v => mainTop + (hi - v) / (hi - lo) * mainH;
    const px = i => x + padL + (n <= 1 ? pw / 2 : i / (n - 1) * pw);
    const cw = Math.max(4, Math.min(13, pw / Math.max(1, n) * 0.7));

    // 图表顶部：日线与均线图例
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    this.text('日线 · 历史', x + 12, y + 4, 9, 'rgba(160,178,210,.75)');
    let lx = x + 82;
    [['MA5', 'rgba(247,201,72,.95)'], ['MA10', 'rgba(110,168,255,.9)'], ['MA20', 'rgba(190,120,255,.85)']].forEach(([label, color]) => {
      ctx.fillStyle = color;
      ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
      ctx.fillText(label, lx, y + 4);
      lx += 31;
    });
    if (active) {
      const names = { MACD: 'MACD(12,26,9)', KDJ: 'KDJ(9,3,3)', RSI: 'RSI14', BOLL: 'BOLL(20,2)', EXPMA: 'EXPMA(12,26)' };
      this.text(names[active] || active, x + w - 10, y + 4, 9, 'rgba(247,201,72,.8)', 'right');
    }

    // 主图横向网格与价格
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      const yy = py(v);
      ctx.strokeStyle = 'rgba(255,255,255,.055)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + padL, yy); ctx.lineTo(x + w - padR, yy); ctx.stroke();
      ctx.fillStyle = 'rgba(150,168,198,.55)';
      ctx.fillText(v.toFixed(1), x + padL - 6, yy);
    }
    ctx.textAlign = 'left';

    // 每一跳的边界
    const bars = (this.state && this.state.stepBars) || [];
    let stop = histN;
    for (let i = 0; i < bars.length; i++) {
      stop += bars[i];
      if (stop >= n) break;
      const bx = px(stop - 1) + 4;
      ctx.strokeStyle = 'rgba(247,201,72,.18)';
      ctx.setLineDash && ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(bx, mainTop); ctx.lineTo(bx, volTop + 8); ctx.stroke();
      ctx.setLineDash && ctx.setLineDash([]);
    }

    // 3D 蜡烛：高光、暗面、投影
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      const up = c.close >= c.open;
      const isHist = i < histN;
      const isLast = i === n - 1;
      const cx = px(i);
      const top = py(Math.max(c.open, c.close));
      const bot = py(Math.min(c.open, c.close));
      const bodyH = Math.max(2, bot - top);
      const light = up ? '#ff7d89' : '#4fe7bd';
      const mid = up ? C.red : C.green;
      const dark = up ? '#a92438' : '#0c7f62';
      ctx.save();
      ctx.globalAlpha = isHist ? 0.5 : 1;
      ctx.strokeStyle = up ? 'rgba(255,96,112,.9)' : 'rgba(34,220,170,.9)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, py(c.high)); ctx.lineTo(cx, py(c.low)); ctx.stroke();
      ctx.shadowColor = up ? 'rgba(255,77,94,.45)' : 'rgba(32,201,151,.4)';
      ctx.shadowBlur = isLast ? 6 : 3;
      ctx.shadowOffsetY = 2;
      const grad = ctx.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0);
      grad.addColorStop(0, light);
      grad.addColorStop(0.35, mid);
      grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      ctx.fillRect(cx - cw / 2, top, cw, bodyH);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ctx.fillRect(cx - cw / 2, top, cw, Math.min(2, bodyH));
      ctx.fillStyle = 'rgba(0,0,0,.22)';
      ctx.fillRect(cx + cw / 2 - 1, top, 1, bodyH);
      if (isLast) {
        ctx.strokeStyle = 'rgba(247,201,72,.95)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx - cw / 2 - 2, top - 2, cw + 4, bodyH + 4);
      }
      ctx.restore();
    }

    // MA 默认免费；EXPMA / BOLL 解锁后叠加
    const series = (vals, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width || 1.1;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = py(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    };
    series(all.ma5, 'rgba(247,201,72,.9)');
    series(all.ma10, 'rgba(110,168,255,.82)');
    series(all.ma20, 'rgba(190,120,255,.75)');
    if (active === 'EXPMA') {
      series(all.ema12, 'rgba(255,160,80,.9)');
      series(all.ema26, 'rgba(120,220,220,.85)');
    }
    if (active === 'BOLL') {
      series(all.boll.up, 'rgba(247,201,72,.55)');
      series(all.boll.mid, 'rgba(110,168,255,.7)');
      series(all.boll.low, 'rgba(247,201,72,.55)');
    }

    // 指标副图
    if (hasPane) {
      ctx.fillStyle = 'rgba(9,15,27,.72)';
      ctx.fillRect(x + 8, paneTop, w - 16, paneH);
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.beginPath(); ctx.moveTo(x + padL, paneTop); ctx.lineTo(x + w - padR, paneTop); ctx.stroke();
    }
    if (active === 'MACD') this.drawMacdPane(x + padL, paneTop + 2, w - padL - padR, paneH - 4, all, px, cw);
    if (active === 'KDJ') this.drawKdjPane(x + padL, paneTop + 2, w - padL - padR, paneH - 4, all, px);
    if (active === 'RSI') this.drawRsiPane(x + padL, paneTop + 2, w - padL - padR, paneH - 4, all, px);

    // 成交量
    ctx.fillStyle = 'rgba(9,15,27,.65)';
    ctx.fillRect(x + 8, volTop, w - 16, y + h - 12 - volTop);
    this.text('VOL', x + 12, volTop + 2, 9, 'rgba(160,178,210,.8)');
    const volBase = y + h - 20;
    const volMax = Math.max(vmax, ...all.volMa10.filter(v => v != null), 1);
    const volY = v => volBase - (v / volMax) * (volH - 14);
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      const cx = px(i);
      const vh = Math.max(1, (c.volume || 0) / volMax * (volH - 14));
      ctx.globalAlpha = i < histN ? 0.45 : 0.9;
      ctx.fillStyle = c.close >= c.open ? 'rgba(255,77,94,.55)' : 'rgba(32,201,151,.55)';
      ctx.fillRect(cx - cw / 2, volBase - vh, cw, vh);
    }
    ctx.globalAlpha = 1;
    const volSeries = (vals, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = volY(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    };
    volSeries(all.volMa5, 'rgba(247,201,72,.8)');
    volSeries(all.volMa10, 'rgba(110,168,255,.7)');

    ctx.fillStyle = 'rgba(150,168,198,.6)';
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
  }

  drawMacdPane(x, y, w, h, all, px, cw) {
    const dif = all.macd.dif, dea = all.macd.dea, hist = all.macd.hist;
    let maxAbs = 0.01;
    for (const v of dif.concat(dea, hist)) if (v != null) maxAbs = Math.max(maxAbs, Math.abs(v));
    const zero = y + h / 2;
    const py = v => zero - v / maxAbs * (h / 2 - 3);
    ctx.strokeStyle = 'rgba(255,255,255,.18)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, zero); ctx.lineTo(x + w, zero); ctx.stroke();
    for (let i = 0; i < hist.length; i++) {
      if (hist[i] == null) continue;
      const cx = px(i);
      const yy = py(hist[i]);
      ctx.fillStyle = hist[i] >= 0 ? 'rgba(255,77,94,.72)' : 'rgba(32,201,151,.72)';
      ctx.fillRect(cx - cw / 2, Math.min(yy, zero), cw, Math.max(1, Math.abs(zero - yy)));
    }
    const line = (vals, color) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1.1; ctx.beginPath();
      let started = false;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = py(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    };
    line(dif, 'rgba(247,201,72,.95)');
    line(dea, 'rgba(220,230,245,.85)');
    this.text('MACD', x + 2, y + 1, 9, 'rgba(247,201,72,.85)');
    const lastDif = dif[dif.length - 1], lastDea = dea[dea.length - 1];
    if (lastDif != null) this.text('DIF ' + lastDif.toFixed(2) + '  DEA ' + (lastDea || 0).toFixed(2), x + w, y + 1, 8, 'rgba(180,195,220,.75)', 'right');
  }

  drawKdjPane(x, y, w, h, all, px) {
    const { k, d, j } = all.kdj;
    const py = v => y + h - Math.max(0, Math.min(100, v)) / 100 * h;
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.setLineDash && ctx.setLineDash([3, 3]);
    [20, 80].forEach(v => {
      ctx.beginPath(); ctx.moveTo(x, py(v)); ctx.lineTo(x + w, py(v)); ctx.stroke();
    });
    ctx.setLineDash && ctx.setLineDash([]);
    const line = (vals, color) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1.1; ctx.beginPath();
      let started = false;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = py(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    };
    line(k, 'rgba(247,201,72,.95)');
    line(d, 'rgba(110,168,255,.9)');
    line(j, 'rgba(200,130,255,.85)');
    this.text('KDJ', x + 2, y + 1, 9, 'rgba(247,201,72,.85)');
    const last = k[k.length - 1];
    if (last != null) this.text('K ' + last.toFixed(1) + '  D ' + (d[d.length - 1] || 0).toFixed(1) + '  J ' + (j[j.length - 1] || 0).toFixed(1), x + w, y + 1, 8, 'rgba(180,195,220,.75)', 'right');
  }

  drawRsiPane(x, y, w, h, all, px) {
    const vals = all.rsi14;
    const py = v => y + h - Math.max(0, Math.min(100, v)) / 100 * h;
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.setLineDash && ctx.setLineDash([3, 3]);
    [30, 70].forEach(v => {
      ctx.beginPath(); ctx.moveTo(x, py(v)); ctx.lineTo(x + w, py(v)); ctx.stroke();
    });
    ctx.setLineDash && ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,160,80,.95)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] == null) continue;
      const xx = px(i), yy = py(vals[i]);
      if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    this.text('RSI', x + 2, y + 1, 9, 'rgba(255,160,80,.9)');
    const last = vals[vals.length - 1];
    if (last != null) this.text('RSI14 ' + last.toFixed(1), x + w, y + 1, 8, 'rgba(180,195,220,.75)', 'right');
  }

  drawIndicatorBar(y) {
    const W = this.W;
    const st = this.state;
    if (!st) return;
    const chips = [
      { name: 'K', label: 'K线', free: true },
      { name: 'VOL', label: 'VOL', free: true },
      { name: 'MA', label: 'MA', free: true }
    ];
    (st.optional || []).forEach(name => chips.push({ name, label: name, free: false }));
    let x = 14;
    const chipH = 28;
    chips.forEach(chip => {
      const label = chip.free ? chip.label : (st.unlocked.includes(chip.name) ? chip.label + ' ✓' : chip.label + ' ·1');
      const cw = Math.max(36, Math.min(82, label.length * 6 + 12));
      if (x + cw > W - 12) return;
      const active = (chip.name === 'K') || (chip.name === 'VOL') || (chip.name === 'MA') || st.activeIndicator === chip.name;
      const unlocked = chip.free || st.unlocked.includes(chip.name);
      this.fillRound(x, y, cw, chipH, 8, active ? '#1d3158' : '#101a2d');
      this.strokeRound(x, y, cw, chipH, 8, active ? 'rgba(247,201,72,.7)' : (unlocked ? '#2d3f63' : '#26324c'));
      this.text(label, x + cw / 2, y + 8, 9, active ? C.gold : (unlocked ? '#b9c8e6' : '#7e8daa'), 'center', active ? 'bold' : 'normal');
      if (!chip.free) this.hit['ind:' + chip.name] = { x, y, w: cw, h: chipH };
      x += cw + 6;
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

  drawActionPad(x, y, w, h) {
    const p = this.state ? this.state.portfolio : { shares: 0 };
    const holding = p.shares > 0;
    const bw = 64, bh = 38, gap = 6;
    const total = bw * 2 + 44 + gap * 2;
    const bx = x + 46;
    const bottom = Math.min(y + h - bh - 10, (this.chartMainBottom || (y + h)) - bh - 8);
    const by = bottom;
    this.fillRound(bx - 6, by - 6, total + 12, bh + 12, 12, 'rgba(7,12,24,.62)');
    this.strokeRound(bx - 6, by - 6, total + 12, bh + 12, 12, 'rgba(90,115,160,.22)');
    const disBuy = this.busy || holding || !!this.result;
    const disSell = this.busy || !holding || !!this.result;
    this.fillRound(bx, by, bw, bh, 10, disBuy ? '#35202b' : '#e33b52');
    if (!disBuy) this.hit.buy = { x: bx, y: by, w: bw, h: bh };
    this.text('买入', bx + bw / 2, by + 10, 13, disBuy ? 'rgba(255,255,255,.38)' : C.white, 'center', 'bold');
    const sx = bx + bw + gap;
    this.fillRound(sx, by, 44, bh, 10, this.busy || !!this.result ? '#1f3031' : '#1cc39a');
    if (!this.busy && !this.result) this.hit.skip = { x: sx, y: by, w: 44, h: bh };
    this.text('跳过', sx + 22, by + 12, 10, this.busy || this.result ? 'rgba(255,255,255,.35)' : '#06251d', 'center', 'bold');
    const tx = sx + 44 + gap;
    this.fillRound(tx, by, bw, bh, 10, disSell ? '#1f3031' : '#1cc39a');
    if (!disSell) this.hit.sell = { x: tx, y: by, w: bw, h: bh };
    this.text('卖出', tx + bw / 2, by + 10, 13, disSell ? 'rgba(255,255,255,.38)' : C.white, 'center', 'bold');
  }

  drawItemDock(y) {
    const W = this.W;
    const st = this.state;
    if (!st) return;
    const items = [
      { key: 'hint', icon: '💡', label: '提示' },
      { key: 'undo', icon: '↩', label: '反悔' },
      { key: 'replay', icon: '⏳', label: '重演' }
    ];
    const gap = 7;
    const iw = (W - 28 - gap * 2) / 3;
    items.forEach((it, i) => {
      const x = 14 + i * (iw + gap);
      const n = st.items ? (st.items[it.key] || 0) : 0;
      this.fillRound(x, y, iw, 48, 10, '#101a2d');
      this.strokeRound(x, y, iw, 48, 10, n > 0 ? '#2d3f63' : '#242d43');
      this.text(it.icon, x + 16, y + 12, 18, n > 0 ? C.gold : '#52617d');
      this.text(it.label, x + 34, y + 8, 10, n > 0 ? '#b9c8e6' : '#67748c');
      this.text('×' + n, x + iw - 10, y + 22, 11, n > 0 ? C.text : '#67748c', 'right', 'bold');
      if (!this.busy && !this.result) this.hit['item:' + it.key] = { x, y, w: iw, h: 48 };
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

  drawSidebar() {
    const W = this.W, H = this.H;
    const sb = this.sidebar;
    ctx.fillStyle = 'rgba(5,8,16,.84)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 36, 340);
    const ch = 358;
    const x = (W - cw) / 2, y = Math.max(28, (H - ch) / 2);
    const g = ctx.createLinearGradient(0, y, 0, y + ch);
    g.addColorStop(0, '#18243d'); g.addColorStop(1, '#0c1324');
    ctx.fillStyle = g;
    this.roundRect(x, y, cw, ch, 18); ctx.fill();
    this.strokeRound(x, y, cw, ch, 18, '#35486f', 1);

    this.text('首页侧边栏入口奖励', W / 2, y + 20, 19, C.text, 'center', 'bold');
    this.text('每天从抖音首页侧边栏进入，领 1 个提示道具', W / 2, y + 48, 11, C.muted, 'center');

    const steps = [
      ['1', '点下方按钮，去抖音首页侧边栏'],
      ['2', '在侧边栏点「牛熊闯关」图标'],
      ['3', '回到游戏，领取今日奖励']
    ];
    steps.forEach((s, i) => {
      const sy = y + 82 + i * 38;
      this.fillRound(x + 22, sy, 22, 22, 11, '#1d2c4a');
      this.text(s[0], x + 33, sy + 4, 11, '#9fb3ff', 'center', 'bold');
      this.text(s[1], x + 52, sy + 5, 12, '#c9d6ec');
    });

    this.fillRound(x + 22, y + 208, cw - 44, 38, 10, '#101a2d');
    this.strokeRound(x + 22, y + 208, cw - 44, 38, 10, '#263451');
    this.text('今日奖励', x + 36, y + 218, 10, C.muted);
    this.text('提示道具 ×1', x + cw - 36, y + 216, 15, C.gold, 'right', 'bold');

    const by = y + 260;
    let label = '去首页侧边栏';
    let color = C.gold;
    let textColor = '#1a1400';
    if (sb.claimed) {
      label = '今天已领取';
      color = '#263451';
      textColor = '#8a9ab8';
    } else if (sb.fromSidebar) {
      label = sb.busy ? '领取中…' : '立即领奖';
    }
    this.fillRound(x + 22, by, cw - 44, 44, 12, color);
    this.text(label, W / 2, by + 11, 15, textColor, 'center', 'bold');
    this.hit.sidebarAction = { x: x + 22, y: by, w: cw - 44, h: 44 };

    if (sb.msg) {
      this.text(sb.msg, W / 2, y + 312, 11, sb.msg.indexOf('失败') >= 0 ? '#ffb3ba' : '#9fb3ff', 'center');
    }

    this.fillRound(x + cw - 38, y + 12, 26, 26, 8, '#1b2438');
    this.text('×', x + cw - 25, y + 15, 18, '#8a9ab8', 'center');
    this.hit.sidebarClose = { x: x + cw - 38, y: y + 12, w: 26, h: 26 };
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
    if (this.sidebar && this.sidebar.show) {
      if (this.inside(this.hit.sidebarClose, x, y)) {
        this.sidebar.show = false;
        this.draw();
        return;
      }
      if (this.inside(this.hit.sidebarAction, x, y)) {
        if (this.sidebar.claimed) return;
        if (this.sidebar.fromSidebar) return this.claimSidebar();
        return this.goSidebar();
      }
      return;
    }
    if (this.inside(this.hit.sidebar, x, y)) return this.openSidebar();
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
    for (const key of Object.keys(this.hit || {})) {
      if (key.indexOf('item:') === 0 && this.inside(this.hit[key], x, y)) {
        const item = key.slice(5);
        if (item === 'undo') return this.undoAction();
        if (item === 'replay') return this.replayLevel();
        if (item === 'hint') return this.useHintItem();
      }
    }
    for (const key of Object.keys(this.hit || {})) {
      if (key.indexOf('ind:') === 0 && this.inside(this.hit[key], x, y)) {
        return this.unlockIndicator(key.slice(4));
      }
    }
    if (this.inside(this.hit.buy, x, y)) return this.act('buy');
    if (this.inside(this.hit.sell, x, y)) return this.act('sell');
    if (this.inside(this.hit.skip, x, y)) return this.act('skip');
  }

  inside(r, x, y) {
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }
}

game = new Game();
if (typeof GameGlobal !== 'undefined') GameGlobal.__game = game;
