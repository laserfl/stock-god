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

// 切到后台/退出游戏：已经做过决策的进行中对局自动结算，避免“白打一局”
if (typeof tt.onHide === 'function') {
  tt.onHide(() => {
    if (game && game.onAppHide) game.onAppHide();
  });
}

const C = {
  bg0: '#241150', bg1: '#4a2a8c', card: 'rgba(52,34,108,.94)', card2: '#2a1b5c',
  line: 'rgba(255,255,255,.22)', text: '#fff8f0', muted: '#cfc2ef', dim: '#9b8cc7',
  red: '#ff5c7a', green: '#37dda2', gold: '#ffd84d', blue: '#7ad7ff',
  white: '#ffffff', pink: '#ff8ac7', purple: '#8b5cf6', orange: '#ff9a4d',
  ink: '#20123f', mint: '#bfffe6'
};

// ===== 视觉方案（0.9.9 提供 5 版供选择，选定后统一铺开） =====
const STYLES = [
  {
    id: 1, key: 'neon', name: '霓虹终端',
    text: '#dbe9f7', muted: 'rgba(219,233,247,.55)', accent: '#40e0ff',
    title: { fillTop: '#f2feff', fillBottom: '#35d6f5', stroke: 3.0, strokeColor: 'rgba(2,14,24,.92)' },
    bar: { top: 'rgba(16,40,60,.92)', bottom: 'rgba(6,18,30,.94)', stroke: 'rgba(64,224,255,.30)' },
    card: {
      r: 12, edge: 0, gloss: false, lw: 1.4,
      fill: { done: ['#0c1a2a', '#07121e'], cur: ['#0e2833', '#081820'], locked: ['rgba(255,255,255,.035)', 'rgba(255,255,255,.015)'] },
      stroke: { done: 'rgba(64,224,255,.30)', cur: 'rgba(64,224,255,.95)', locked: 'rgba(255,255,255,.10)' },
      nameCol: { done: '#dbe9f7', cur: '#eafeff', locked: 'rgba(219,233,247,.32)' },
      chip: { mode: 'bracket', col: { done: '#5fe6ff', cur: '#7ff4ff', locked: 'rgba(255,255,255,.32)' } },
      glow: { done: 0, cur: 14 }
    },
    num: {
      family: '"Arial Narrow",Impact,"PingFang SC",sans-serif', weight: 300, skew: -0.06,
      fill: { done: ['#c8f8ff', '#25a8c8'], cur: ['#ffffff', '#6fecff'], locked: ['#4d636f', '#33434d'] },
      stroke: 0, glow: 'rgba(64,224,255,.9)', glowBlur: 12
    },
    btn: { style: 'ghost', r: 9, edge: 0, top: 'rgba(64,224,255,.14)', bottom: 'rgba(64,224,255,.03)', strokeColor: 'rgba(64,224,255,.72)', color: '#cdf8ff', lw: 1.4, gloss: false }
  },
  {
    id: 2, key: 'candy', name: '糖果街机',
    text: '#fffdf6', muted: 'rgba(255,253,246,.62)', accent: '#ffd166',
    title: { fillTop: '#ffffff', fillBottom: '#ffd166', stroke: 7, strokeColor: 'rgba(28,10,4,.85)' },
    bar: { top: 'rgba(38,22,52,.92)', bottom: 'rgba(22,12,32,.96)', stroke: 'rgba(255,209,102,.55)' },
    card: {
      r: 20, edge: 6, gloss: true, lw: 2.4,
      fill: { done: ['#3b6ea8', '#1d3d63'], cur: ['#ffd76e', '#f08f1e'], locked: ['#3a4356', '#222a38'] },
      stroke: { done: 'rgba(255,255,255,.75)', cur: '#ffffff', locked: 'rgba(255,255,255,.22)' },
      nameCol: { done: '#ffffff', cur: '#3a1d00', locked: 'rgba(255,255,255,.45)' },
      chip: { mode: 'candy', bg: { done: 'rgba(255,255,255,.22)', cur: 'rgba(70,32,0,.85)', locked: 'rgba(255,255,255,.12)' }, col: { done: '#ffffff', cur: '#ffe9a8', locked: 'rgba(255,255,255,.5)' } },
      glow: { done: 0, cur: 16 }
    },
    num: {
      family: '"Arial Black","Arial Bold",Impact,sans-serif', weight: 900, skew: -0.14,
      fill: { done: ['#fffdf0', '#ffd95f'], cur: ['#7a4700', '#5f3600'], locked: ['#6d7686', '#4a525f'] },
      stroke: 5.5, strokeCol: { done: 'rgba(9,18,32,.85)', cur: 'rgba(255,250,232,.8)', locked: 'rgba(20,26,36,.5)' }, glowBlur: 6
    },
    btn: { style: 'solid', r: 16, edge: 6, top: '#ffd76e', bottom: '#ef9a1c', color: '#3a1d00', strokeColor: 'rgba(255,255,255,.9)', lw: 2, gloss: true }
  },
  {
    id: 3, key: 'metal', name: '军用 HUD',
    text: '#e8e3d6', muted: 'rgba(232,227,214,.5)', accent: '#ffb02e',
    title: { fillTop: '#f6f1e4', fillBottom: '#ffb02e', stroke: 2.6, strokeColor: 'rgba(10,10,12,.9)' },
    bar: { top: 'rgba(38,40,46,.96)', bottom: 'rgba(24,26,30,.98)', stroke: 'rgba(255,176,46,.35)' },
    card: {
      r: 3, edge: 0, gloss: false, lw: 1.2,
      fill: { done: ['#2c3138', '#1d2126'], cur: ['#3a3529', '#221f18'], locked: ['#1a1d21', '#141619'] },
      stroke: { done: 'rgba(150,160,172,.42)', cur: '#ffb02e', locked: 'rgba(120,130,142,.20)' },
      nameCol: { done: '#e8e3d6', cur: '#ffe6b8', locked: 'rgba(232,227,214,.30)' },
      chip: { mode: 'tag', col: { done: '#c9a86a', cur: '#ffb02e', locked: 'rgba(232,227,214,.3)' } },
      glow: { done: 0, cur: 10 }
    },
    num: {
      family: '"Arial Black",Impact,"PingFang SC",sans-serif', weight: 900, skew: 0,
      fill: { done: ['#d9d2c1', '#8e8676'], cur: ['#ffd98a', '#e08c14'], locked: ['#55595f', '#3a3e44'] },
      stroke: 0, glowBlur: 0
    },
    btn: { style: 'metal', r: 3, edge: 3, top: '#3a4047', bottom: '#22262b', color: '#ffd98a', strokeColor: 'rgba(255,176,46,.55)', lw: 1.3, gloss: false }
  },
  {
    id: 4, key: 'ink', name: '水墨朱砂',
    text: '#2b2620', muted: 'rgba(43,38,32,.55)', accent: '#c1402c',
    title: { fillTop: '#241d17', fillBottom: '#8c3a28', stroke: 1.6, strokeColor: 'rgba(248,242,229,.85)' },
    bar: { top: 'rgba(250,245,234,.96)', bottom: 'rgba(240,232,216,.98)', stroke: 'rgba(43,38,32,.25)' },
    card: {
      r: 6, edge: 0, gloss: false, lw: 1.4,
      fill: { done: ['#f6efe0', '#e8dfcb'], cur: ['#fdf7ea', '#f4e8cf'], locked: ['rgba(43,38,32,.05)', 'rgba(43,38,32,.03)'] },
      stroke: { done: 'rgba(43,38,32,.32)', cur: '#c1402c', locked: 'rgba(43,38,32,.16)' },
      nameCol: { done: '#2b2620', cur: '#8f2c1c', locked: 'rgba(43,38,32,.32)' },
      chip: { mode: 'seal', bg: { done: 'rgba(43,38,32,.08)', cur: '#c1402c', locked: 'rgba(43,38,32,.06)' }, col: { done: '#5a4a33', cur: '#fdf7ea', locked: 'rgba(43,38,32,.35)' } },
      glow: { done: 0, cur: 8 }
    },
    num: {
      family: '"Songti SC",STSong,"KaiTi","PingFang SC",serif', weight: 700, skew: 0,
      fill: { done: ['#3b332a', '#6b5c46'], cur: ['#a3301c', '#c1402c'], locked: ['#a99c86', '#8f8571'] },
      stroke: 0, glowBlur: 0
    },
    btn: { style: 'paper', r: 6, edge: 0, top: '#fdf7ea', bottom: '#ece2cd', color: '#7a2a1c', strokeColor: 'rgba(43,38,32,.35)', lw: 1.4, gloss: false }
  },
  {
    id: 5, key: 'glass', name: '玻璃极简',
    text: 'rgba(255,255,255,.95)', muted: 'rgba(255,255,255,.48)', accent: '#8ff0d0',
    title: { fillTop: '#ffffff', fillBottom: 'rgba(255,255,255,.72)', stroke: 2.2, strokeColor: 'rgba(6,20,26,.55)' },
    bar: { top: 'rgba(255,255,255,.10)', bottom: 'rgba(255,255,255,.05)', stroke: 'rgba(255,255,255,.20)' },
    card: {
      r: 24, edge: 0, gloss: false, lw: 1.1,
      fill: { done: ['rgba(255,255,255,.10)', 'rgba(255,255,255,.05)'], cur: ['rgba(143,240,208,.20)', 'rgba(143,240,208,.08)'], locked: ['rgba(255,255,255,.04)', 'rgba(255,255,255,.02)'] },
      stroke: { done: 'rgba(255,255,255,.22)', cur: 'rgba(143,240,208,.85)', locked: 'rgba(255,255,255,.10)' },
      nameCol: { done: 'rgba(255,255,255,.92)', cur: '#ffffff', locked: 'rgba(255,255,255,.35)' },
      chip: { mode: 'text', col: { done: 'rgba(255,255,255,.6)', cur: '#8ff0d0', locked: 'rgba(255,255,255,.3)' } },
      glow: { done: 0, cur: 18 }
    },
    num: {
      family: '"Helvetica Neue",Arial,"PingFang SC",sans-serif', weight: 200, skew: 0,
      fill: { done: ['#ffffff', 'rgba(255,255,255,.55)'], cur: ['#ffffff', '#8ff0d0'], locked: ['rgba(255,255,255,.22)', 'rgba(255,255,255,.12)'] },
      stroke: 0, glowBlur: 0
    },
    btn: { style: 'glass', r: 18, edge: 0, top: 'rgba(255,255,255,.14)', bottom: 'rgba(255,255,255,.06)', color: 'rgba(255,255,255,.92)', strokeColor: 'rgba(255,255,255,.26)', lw: 1.2, gloss: false }
  }
];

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

    this.bgmOn = getStorage('nz_bgm_on', '1') !== '0';
    this.sfxOn = getStorage('nz_sfx_on', '1') !== '0';
    this.settings = false;
    this.bgm = null;
    this.audioStarted = false;
    this.sfx = { win: null, lose: null };
    this.recorder = null;
    this.recording = false;
    this.videoPath = '';
    this.videoPathAt = 0;
    this.pendingVideoShare = false;
    this.shareMsg = '';
    this.dialog = null;
    this.idleTip = false;
    this.idleTimer = null;
    this.idleHideTimer = null;
    this.scene = 'select';
    // 视觉方案：1 霓虹终端 / 2 糖果街机 / 3 军用 HUD / 4 水墨朱砂 / 5 玻璃极简
    this.styleId = 1;
    try {
      if (typeof window !== 'undefined' && window.__STYLE) this.styleId = clamp(Number(window.__STYLE) || 1, 1, STYLES.length);
    } catch (e) {}
    this.summary = { cash: 10000, totalPnl: 0, totalReturnPct: 0, runs: 0, totalStars: 0 };
    this.selectPage = 0;
    this.overlayBusy = 0;   // 拉起广告/关注面板/分享等外部界面时，onHide 不触发自动结算
    this.abandoning = false;
    this.abandonTry = 0;
    this.rank = null;
    this.board = null; // 排行榜浮层：{ tab: 0 }
    this.toast = null;
    this.cross = null;
    this.drag = null;
    this.geo = null;
    const stTop = (sys.safeArea && sys.safeArea.top) || sys.statusBarHeight || 0;
    this.topPad = Math.max(10, Math.min(stTop + 8, 56));
    this.initAudio();
    this.initRecorder();
    if (typeof tt.onShareAppMessage === 'function') {
      tt.onShareAppMessage(() => this.sharePayload('menu'));
    }

    tt.onTouchStart(e => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      this.onTap(Number(t.clientX), Number(t.clientY));
    });

    tt.onTouchMove(e => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      this.onMove(Number(t.clientX), Number(t.clientY));
    });

    tt.onTouchEnd(e => {
      const t = (e.changedTouches && e.changedTouches[0]) || null;
      this.onEnd(t ? Number(t.clientX) : null, t ? Number(t.clientY) : null);
    });

    if (latestShow) this.onAppShow(latestShow);
    this.checkSidebar();
    this.boot();
  }

  // ---------- 音乐 / 录屏 / 分享 ----------

  initAudio() {
    if (typeof tt.createInnerAudioContext !== 'function') return;
    try {
      this.bgm = tt.createInnerAudioContext();
      this.bgm.src = 'assets/bgm-loop.wav';
      this.bgm.loop = true;
      this.bgm.volume = 0.26;
      if (typeof this.bgm.obeyMuteSwitch !== 'undefined') this.bgm.obeyMuteSwitch = false;
    } catch (e) {
      this.bgm = null;
    }
  }

  playSfx(kind) {
    if (!this.sfxOn || typeof tt.createInnerAudioContext !== 'function') return;
    try {
      if (!this.sfx[kind]) {
        const a = tt.createInnerAudioContext();
        a.src = kind === 'win' ? 'assets/sfx-win.wav' : 'assets/sfx-lose.wav';
        a.volume = 0.55;
        if (typeof a.obeyMuteSwitch !== 'undefined') a.obeyMuteSwitch = false;
        this.sfx[kind] = a;
      }
      const a = this.sfx[kind];
      try { a.stop(); } catch (e) {}
      a.play();
    } catch (e) {}
  }

  startAudioOnce() {
    if (this.audioStarted || !this.bgm || !this.bgmOn) return;
    this.audioStarted = true;
    try { this.bgm.play(); } catch (e) {}
  }

  toggleBgm() {
    this.bgmOn = !this.bgmOn;
    setStorage('nz_bgm_on', this.bgmOn ? '1' : '0');
    if (!this.bgm) {
      this.initAudio();
    }
    try {
      if (this.bgmOn) { this.audioStarted = true; this.bgm.play(); }
      else this.bgm.pause();
    } catch (e) {}
    this.draw();
  }

  toggleSfx() {
    this.sfxOn = !this.sfxOn;
    setStorage('nz_sfx_on', this.sfxOn ? '1' : '0');
    if (this.sfxOn) this.playSfx('win');
    this.draw();
  }

  initRecorder() {
    if (typeof tt.getGameRecorderManager !== 'function') return;
    try {
      this.recorder = tt.getGameRecorderManager();
      this.recorder.onStop(res => {
        this.recording = false;
        this.videoPath = (res && res.videoPath) || '';
        this.videoPathAt = this.videoPath ? Date.now() : 0;
        if (this.pendingVideoShare) {
          this.pendingVideoShare = false;
          setTimeout(() => this.shareVideoNow(), 350);
          return;
        }
        this.shareMsg = this.videoPath ? '录屏已准备好，可以分享到抖音了' : '录屏没有生成，请重试';
        this.draw();
      });
      this.recorder.onError(() => {
        this.recording = false;
        this.videoPath = '';
        this.pendingVideoShare = false;
        this.shareMsg = '录屏出错，请重试';
        this.draw();
      });
    } catch (e) {
      this.recorder = null;
    }
  }

  startRecording() {
    if (!this.recorder || this.recording) return;
    this.videoPath = '';
    try {
      this.recorder.start({ duration: 180 });
      this.recording = true;
    } catch (e) {}
  }

  stopRecording() {
    if (!this.recorder || !this.recording) return;
    try { this.recorder.stop(); } catch (e) {}
  }

  shareTitle() {
    const r = this.result;
    const n = this.levelIndex + 1;
    if (r) return '我在《牛熊闯关》第' + n + '关拿到' + r.stars + '星，收益' + (r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%，累计总资产' + fmt(r.equity) + '，你能超过我吗？';
    return '《牛熊闯关》看K线做决策，5跳挑战你的盘感！';
  }

  sharePayload(kind) {
    const title = this.shareTitle();
    const base = {
      title,
      desc: '历史K线闯关，娱乐计分，不构成投资建议。',
      query: 'from=share&level=' + (this.levelIndex + 1),
      success: () => { this.shareMsg = '分享成功'; this.draw(); },
      fail: () => { this.shareMsg = '分享已取消或失败'; this.draw(); }
    };
    if (kind === 'video') {
      base.channel = 'video';
      // createChallenge / video_title 是 video 通道的必填项，缺了会被发布器判为失效
      base.extra = {
        createChallenge: false,
        video_title: title,
        videoTopics: ['牛熊闯关', 'K线闯关', '小游戏'],
        hashtag_list: ['牛熊闯关', 'K线闯关', '小游戏'],
        withVideoId: true
      };
      if (this.videoPath) base.extra.videoPath = this.videoPath;
    } else if (kind === 'picture') {
      const path = this.buildShareCard();
      if (!path) return base;
      base.channel = 'picture';
      base.extra = {
        picturePath: [path],
        contentTitle: title,
        contentDescription: '来《牛熊闯关》挑战历史K线决策！',
        hashtag_list: ['牛熊闯关', 'K线闯关', '小游戏']
      };
    }
    return base;
  }

  buildShareCard() {
    if (typeof tt.createCanvas !== 'function') return '';
    try {
      const c = tt.createCanvas();
      const w = 600, h = 800;
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#3c1d79');
      grad.addColorStop(0.55, '#6b42c8');
      grad.addColorStop(1, '#241150');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        const x = (i * 97 + 31) % w, y = (i * 53 + 19) % h;
        g.fillStyle = 'rgba(255,255,255,' + (0.12 + (i % 4) * 0.06) + ')';
        g.beginPath(); g.arc(x, y, 2 + (i % 3), 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.16)';
      g.beginPath(); g.arc(90, 110, 58, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd84d';
      g.beginPath(); g.arc(90, 110, 40, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff8f0';
      g.font = 'bold 42px sans-serif';
      g.textAlign = 'center';
      g.fillText('牛熊闯关', w / 2, 92);
      g.font = 'bold 26px sans-serif';
      g.fillStyle = '#cfc2ef';
      g.fillText('看 K 线 · 做决策 · 闯关卡', w / 2, 136);
      const r = this.result || { stars: 0, returnPct: 0, pnl: 0, equity: 10000, totalPct: 0 };
      const sum = this.summary || {};
      const runs = Number(sum.runs || 1);
      const totalPnl = Number(r.totalPct != null && r.equity != null ? (r.equity - 10000) : 0);
      g.fillStyle = 'rgba(32,18,63,.72)';
      g.fillRect(70, 190, w - 140, 340);
      g.strokeStyle = '#ffd84d'; g.lineWidth = 4;
      g.strokeRect(70, 190, w - 140, 340);

      g.fillStyle = '#fff8f0';
      g.font = 'bold 28px sans-serif';
      g.fillText('我的闯关战绩', w / 2, 236);

      g.font = 'bold 68px sans-serif';
      g.fillStyle = '#ffd84d';
      g.fillText('★'.repeat(Math.max(0, r.stars)), w / 2, 316);

      g.font = 'bold 46px sans-serif';
      g.fillStyle = '#ff8aa4';
      g.fillText((r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%', w / 2, 384);
      g.font = '20px sans-serif';
      g.fillStyle = '#cfc2ef';
      g.fillText('本关收益率', w / 2, 404);

      g.font = 'bold 30px sans-serif';
      g.fillStyle = '#fff8f0';
      g.fillText('闯关 ' + runs + ' 次', w / 2 - 120, 462);
      g.fillText('共赚 ' + (totalPnl >= 0 ? '+' : '') + fmt(totalPnl) + ' 元', w / 2 + 110, 462);
      g.font = '20px sans-serif';
      g.fillStyle = '#cfc2ef';
      g.fillText('总收益率 ' + (Number(r.totalPct || 0) >= 0 ? '+' : '') + fmt(r.totalPct || 0) + '%', w / 2, 492);

      g.fillStyle = '#ffd84d';
      g.beginPath();
      const bx = 130, by = 580, bw = 340, bh = 86, br = 43;
      g.moveTo(bx + br, by);
      g.arcTo(bx + bw, by, bx + bw, by + bh, br);
      g.arcTo(bx + bw, by + bh, bx, by + bh, br);
      g.arcTo(bx, by + bh, bx, by, br);
      g.arcTo(bx, by, bx + bw, by, br);
      g.closePath();
      g.fill();
      g.fillStyle = '#20123f';
      g.font = 'bold 32px sans-serif';
      g.fillText('来挑战我', w / 2, by + bh / 2 + 11);
      g.fillStyle = '#cfc2ef';
      g.font = '20px sans-serif';
      g.fillText('抖音搜索「牛熊闯关」', w / 2, 724);
      const opts = { x: 0, y: 0, width: w, height: h, destWidth: 600, destHeight: 800, fileType: 'png' };
      if (typeof c.toTempFilePathSync === 'function') return c.toTempFilePathSync(opts);
      return '';
    } catch (e) {
      return '';
    }
  }

  shareResult(kind) {
    if (this.shareBusy) return;
    if (kind === 'picture' && !this.result) return;
    if (kind === 'video') {
      this.shareVideoNow();
      return;
    }
    if (typeof tt.shareAppMessage !== 'function') {
      this.shareMsg = '当前版本不支持分享，请升级抖音';
      this.draw();
      return;
    }
    this.shareBusy = true;
    this.shareMsg = '正在生成分享图…';
    this.draw();
    try {
      tt.shareAppMessage(this.sharePayload(kind));
    } catch (e) {
      this.shareMsg = '分享失败：' + (e.message || '未知错误');
      this.draw();
    }
    setTimeout(() => { this.shareBusy = false; this.draw(); }, 1500);
  }

  // 视频分享：录屏文件是临时文件，可能被系统清理，也可能还在录制中。
  // 统一走这里：先等录屏收尾 → 校验文件 → 再拉起发布器。
  shareVideoNow() {
    if (this.shareBusy) return;
    if (typeof tt.shareAppMessage !== 'function') {
      this.shareMsg = '当前版本不支持分享，请升级抖音';
      this.draw();
      return;
    }
    if (this.recording) {
      this.pendingVideoShare = true;
      this.shareMsg = '正在收尾录屏，马上拉起发布器…';
      this.draw();
      this.stopRecording();
      setTimeout(() => {
        if (!this.pendingVideoShare) return;
        this.pendingVideoShare = false;
        this.recording = false;
        this.shareMsg = '录屏没拿到，直接拍一段';
        this.draw();
        this.shareVideoNow();
      }, 2500);
      return;
    }
    if (!this.videoPath) {
      this.shareMsg = '这局没录到视频，玩一局后再分享';
      this.draw();
      return;
    }
    if (typeof tt.getFileSystemManager === 'function') {
      let ok = true;
      try { tt.getFileSystemManager().accessSync(this.videoPath); } catch (e) { ok = false; }
      if (!ok) {
        this.videoPath = '';
        this.shareMsg = '录屏文件已过期，重玩一局再分享';
        this.draw();
        return;
      }
    }
    this.shareBusy = true;
    this.shareMsg = '正在打开抖音发布器…';
    this.draw();
    try {
      tt.shareAppMessage(this.sharePayload('video'));
    } catch (e) {
      this.shareMsg = '分享失败：' + (e.message || '未知错误');
      this.draw();
    }
    setTimeout(() => { this.shareBusy = false; this.draw(); }, 2000);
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
    if (this.audioStarted && this.bgm && this.bgmOn) {
      try { this.bgm.play(); } catch (e) {}
    }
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
    this.state = null;
    this.scene = 'start';
    this.loadingText = '正在进入市场…';
    this.draw();
    try {
      await this.login();
      this.cfg = await this.request('/api/config', { auth: false });
      const list = await this.request('/api/levels');
      this.levels = list.levels || [];
      this.summary = list.summary || this.summary;
      if (!this.levels.length) throw new Error('关卡库为空');
      this.busy = false;
      this.selectPage = 0;
      this.draw();
      this.request('/api/rank').then((r) => { this.rank = r; this.draw(); }).catch(() => {});
    } catch (e) {
      this.error = e.message || '进入失败';
      this.busy = false;
      this.draw();
    }
  }

  // 回到选关页：重新拉一次关卡，保证星星/首次得分是最新的
  async openSelect() {
    this.scene = 'select';
    this.state = null;
    this.result = null;
    this.cross = null;
    this.dialog = null;
    this.board = null;
    this.shareMsg = '';
    this.busy = false;
    this.stopRecording();
    this.draw();
    try {
      const list = await this.request('/api/levels');
      this.levels = list.levels || this.levels;
      this.summary = list.summary || this.summary;
      this.draw();
      this.request('/api/rank').then((r) => { this.rank = r; this.draw(); }).catch(() => {});
    } catch (e) {}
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
      this.summary = r.summary || this.summary;
      this.scene = 'play';
      this.cross = null;
      this.state = {
        runId: r.runId,
        level: r.level,
        history: r.history || [],
        warmup: r.warmup || [],
        historyN: (r.history || []).length,
        note: (r.level && r.level.note) || '',
        story: (r.level && r.level.story) || '',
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
      this.shareMsg = '';
      this.dialog = null;
      this.idleTip = false;
      this.pendingVideoShare = false;
      this.startRecording();
      this.resetIdle();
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
    this.cross = null;
    const frame = this.state.frame;
    this.request('/api/run/step', {
      method: 'POST',
      data: { runId: this.state.runId, frame, action }
    }).then(r => {
      if (r.done) {
        this.applyResult(r);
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

  // 结算落地：正常打完 / 中途退出共用一套，保证两种路径的账户与榜单刷新一致
  applyResult(r) {
    if (!r || !r.result) return;
    const st = this.state;
    this.result = r.result;
    if (st) {
      st.result = r.result;
      const played = r.earlyExit && r.playedBars != null ? r.playedBars : (r.result.play || []).length;
      st.visible = (st.history || []).concat((r.result.play || []).slice(0, played));
      const eq = Number(r.result.equity) || Number(st.portfolio && st.portfolio.equity) || 0;
      st.portfolio = { equity: eq, returnPct: r.result.returnPct, shares: 0, price: 0, startCash: r.result.startCash, pnl: r.result.pnl };
      st.summary = this.summary;
      st.frame = st.totalFrames;
      st.endedEarly = !!r.earlyExit;
    }
    if (r.summary) this.summary = r.summary;
    this.log = r.earlyExit ? '中途退出，已按当前价结算本关。' : '本局结束。';
    if (r.earlyExit) this.result.earlyExit = true;
    this.stopRecording();
    this.idleTip = false;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    // 0.00% 不放失败音，避免刚进关就响一次
    if (r.result.returnPct > 0) this.playSfx('win');
    else if (r.result.returnPct < 0) this.playSfx('lose');
    // 结算后刷新关卡/账户，保证「下一关」解锁状态与累计资产是最新的
    this.request('/api/levels').then(l => {
      this.levels = l.levels || this.levels;
      this.summary = l.summary || this.summary;
      this.draw();
    }).catch(() => {});
    this.request('/api/rank').then(rk => { this.rank = rk; }).catch(() => {});
    this.draw();
  }

  // 中途退出：只在「已经做过至少一次决策」时结算；广告/关注/分享拉起的 onHide 不算退出
  onAppHide() {
    if (this.overlayBusy > 0) return;
    if (this.scene !== 'play' || this.result || !this.state) return;
    if (Number(this.state.frame || 1) <= 1) return;
    if (this.abandoning) return;
    this.abandoning = true;
    this.abandonTry = Date.now();
    this.request('/api/run/abandon', { method: 'POST', data: { runId: this.state.runId } })
      .then(r => {
        this.abandoning = false;
        if (r && r.done) this.applyResult(r);
      })
      .catch(() => { this.abandoning = false; });
  }

  // 点「返回」离开进行中的关卡：同样按当前价结算，不能白打
  exitLevel() {
    const st = this.state;
    if (!st || this.result || this.busy) return this.openSelect();
    if (Number(st.frame || 1) <= 1) return this.openSelect();
    this.busy = true;
    this.request('/api/run/abandon', { method: 'POST', data: { runId: st.runId } })
      .catch(() => {})
      .then(r => {
        this.busy = false;
        if (r && r.done) this.applyResult(r);
        this.openSelect();
        this.showToast('已按当前价结算本关');
      });
  }

  // ---------- 关注抖音号 / 添加桌面 ----------

  followDouyin() {
    if (typeof tt.openAwemeUserProfile !== 'function') {
      this.showToast('当前版本不支持关注，请升级抖音');
      return;
    }
    this.overlayBusy++;
    try {
      tt.openAwemeUserProfile({
        success: res => {
          this.overlayBusy = Math.max(0, this.overlayBusy - 1);
          this.showToast(res && res.hasFollowed ? '已关注，福利在做了' : '已打开官方抖音号主页');
        },
        fail: res => {
          this.overlayBusy = Math.max(0, this.overlayBusy - 1);
          const no = res && (res.errNo || res.errCode);
          // 21102 / -5：后台还没绑定要展示的抖音号
          this.showToast(no === 21102 || no === -5 ? '还没绑定官方抖音号，稍后再试' : '打开抖音号失败，稍后再试');
        }
      });
    } catch (e) {
      this.overlayBusy = Math.max(0, this.overlayBusy - 1);
      this.showToast('打开抖音号失败，稍后再试');
    }
  }

  // 必须在 tt.onTouchEnd 回调里同步调用，否则平台会拒绝
  addShortcutNow() {
    if (typeof tt.addShortcut !== 'function') {
      this.showToast('当前版本不支持添加到桌面');
      return;
    }
    try {
      tt.addShortcut({
        success: () => this.showToast('已添加到桌面'),
        fail: err => {
          const msg = String((err && err.errMsg) || '');
          this.showToast(msg.indexOf('cancel') >= 0 ? '已取消添加' : '添加失败，稍后再试');
        }
      });
    } catch (e) {
      this.showToast('添加失败，稍后再试');
    }
  }

  // ---------- 弹窗 ----------

  openDialog(d) {
    this.dialog = d;
    this.idleTip = false;
    this.draw();
  }

  closeDialog() {
    this.dialog = null;
    this.draw();
  }

  // ---------- 指标解锁：先确认，再扣免费次数/提示道具 ----------
  // 同时只挂一个指标：点另一个就换过去，点自己就是关掉（避免 BOLL/EXPMA 压在 MA 上）。

  clickIndicator(name) {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!(st.optional || []).includes(name)) return;
    if (st.activeIndicator === name) {
      st.activeIndicator = '';
      this.log = '已关闭 ' + name + ' 指标。';
      this.draw();
      return;
    }
    if (st.unlocked.includes(name)) {
      st.activeIndicator = name;
      this.log = '当前只看 ' + name + '，再点一次可关闭。';
      this.draw();
      return;
    }
    const free = Number(st.hints || 0) > 0;
    const hintItems = (st.items && Number(st.items.hint)) || 0;
    if (free) {
      this.openDialog({
        kind: 'unlock',
        name,
        title: '解锁指标 ' + name,
        text: '每关可免费解锁 1 个指标。确认解锁后可在图上查看，来回切换不再消耗。',
        ok: '确认解锁'
      });
    } else if (hintItems > 0) {
      this.openDialog({
        kind: 'unlock',
        name,
        title: '解锁指标 ' + name,
        text: '本关免费解锁已用完，本次将消耗 1 个提示道具（当前 ' + hintItems + ' 个）。',
        ok: '消耗道具解锁'
      });
    } else {
      this.openDialog({
        kind: 'ad',
        item: 'hint',
        name,
        title: '提示道具不足',
        text: '看一段激励视频可获得 1 个提示道具，看完自动到账。',
        ok: '看视频获取'
      });
    }
  }

  unlockIndicator(name) {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!(st.optional || []).includes(name)) return;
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
      this.showToast((r.source === 'free' ? '用掉本关免费提示，解锁 ' : '消耗 1 个提示道具，解锁 ') + name);
    }).catch(e => {
      this.log = e.status === 409 ? '提示次数和提示道具都不足。' : ('解锁失败：' + (e.message || '未知错误'));
    }).then(() => {
      this.busy = false;
      this.draw();
    });
  }

  // ---------- 激励视频 ----------

  watchAd(item, after) {
    this.dialog = null;
    const cfg = this.cfg || {};
    if (!cfg.adUnitId) {
      this.openDialog({
        kind: 'info',
        title: '广告位还没配置',
        text: '激励视频广告位还没开通，暂时领不到道具。可以每天从抖音首页侧边栏进来领 1 个提示道具。',
        ok: '知道了'
      });
      return;
    }
    if (typeof tt.createRewardedVideoAd !== 'function') {
      this.openDialog({ kind: 'info', title: '当前版本不支持', text: '请升级抖音后再试。', ok: '知道了' });
      return;
    }
    try {
      if (!this.ad) this.ad = tt.createRewardedVideoAd({ adUnitId: cfg.adUnitId });
      const ad = this.ad;
      const onClose = res => {
        try { ad.offClose(onClose); } catch (e) {}
        this.overlayBusy = Math.max(0, this.overlayBusy - 1);
        if (res && res.isEnded) this.claimAdItem(item, after);
        else { this.log = '视频没看完，没有领到道具'; this.draw(); }
      };
      ad.onClose(onClose);
      this.overlayBusy++;
      const show = ad.show();
      if (show && show.catch) {
        show.catch(() => ad.load().then(() => ad.show()).catch(() => {
          this.overlayBusy = Math.max(0, this.overlayBusy - 1);
          this.log = '广告加载失败，稍后再试';
          this.draw();
        }));
      }
    } catch (e) {
      this.overlayBusy = Math.max(0, this.overlayBusy - 1);
      this.log = '广告拉起失败：' + (e.message || '未知错误');
      this.draw();
    }
  }

  claimAdItem(item, after) {
    this.request('/api/items/ad', { method: 'POST', data: { type: item } }).then(r => {
      if (this.state) this.state.items = r.items || this.state.items;
      const label = { hint: '提示', undo: '反悔', replay: '重演' }[item] || '道具';
      this.log = '看广告获得 1 个' + label + '道具。';
      this.draw();
      if (after) after();
    }).catch(e => {
      this.log = (e && e.message) || '领取失败';
      this.draw();
    });
  }

  undoAction() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!st.items || Number(st.items.undo) <= 0) {
      this.openDialog({
        kind: 'ad',
        item: 'undo',
        title: '反悔道具不足',
        text: '看一段激励视频可获得 1 个反悔道具，看完自动到账。',
        ok: '看视频获取'
      });
      return;
    }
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

  // 再玩本关：消耗 1 个重演道具（结算页和进行中都能用），没有就看广告
  replayLevel() {
    if (this.busy || !this.state) return;
    const st = this.state;
    const replayN = Number((st.items && st.items.replay) || 0);
    if (replayN <= 0) {
      this.openDialog({
        kind: 'ad',
        item: 'replay',
        after: 'replay',
        title: '重演道具不足',
        text: '再玩本关要消耗 1 个重演道具。看一段激励视频可获得 1 个，看完自动到账。',
        ok: '看视频获取'
      });
      return;
    }
    if (this.busy) return;
    this.busy = true;
    this.log = '正在重演本关…';
    this.draw();
    const req = this.result
      ? this.request('/api/items/use', { method: 'POST', data: { type: 'replay' } })
      : this.request('/api/run/item', { method: 'POST', data: { runId: st.runId, item: 'replay' } });
    req.then(r => {
      if (r && r.items) st.items = r.items;
      this.startLevel(st.level.id);
    }).catch(e => {
      this.busy = false;
      this.log = e.status === 409 ? (e.message || '重演道具不足') : ('重演失败：' + (e.message || '未知错误'));
      this.draw();
    });
  }

  replayThenStart(levelId) {
    if (this.busy) return;
    this.busy = true;
    this.draw();
    this.request('/api/items/use', { method: 'POST', data: { type: 'replay' } }).then(() => {
      this.busy = false;
      this.startLevel(levelId);
    }).catch(e => {
      this.busy = false;
      if (e.status === 409) {
        this.openDialog({
          kind: 'ad', item: 'replay', after: 'start', levelId,
          title: '重演道具不足',
          text: '再玩已通关的关卡要消耗 1 个重演道具。看一段激励视频可获得 1 个，看完自动到账。',
          ok: '看视频获取'
        });
      } else {
        this.log = '重演失败：' + (e.message || '未知错误');
        this.draw();
      }
    });
  }

  useHintItem() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!st) return;
    const locked = (st.optional || []).filter(name => !st.unlocked.includes(name));
    if (!locked.length) {
      this.openDialog({ kind: 'info', title: '指标都解锁了', text: '本关可选指标已经全部解锁，再点指标栏即可来回切换。', ok: '知道了' });
      return;
    }
    this.openDialog({
      kind: 'pick',
      title: '选一个指标解锁',
      text: '解锁后本关可随时切换查看。',
      options: locked,
      ok: '取消'
    });
  }

  // 点某个关卡：已通关的再玩要耗 1 个重演；未解锁的关卡直接拦下
  chooseLevel(id) {
    const i = this.levels.findIndex(l => l.id === id);
    if (i < 0) return;
    const lv = this.levels[i];
    this.levelIndex = i;
    if (!this.levelUnlocked(i)) return this.askUnlockAll(i);
    if (Number(lv.plays || 0) > 0) {
      this.openDialog({
        kind: 'replayLevel',
        levelId: id,
        title: '第 ' + (i + 1) + ' 关已经通关了',
        text: '这一关已经通关完成，再玩一次需要消耗一个历史重演道具，不会刷新首次通关收益。',
        ok: '消耗一个重演道具'
      });
      return;
    }
    this.startLevel(id);
  }

  // 关卡是否已解锁：第 1 关永久开；其余关要前一关通关；当天看过 3 次广告则全开
  levelUnlocked(i) {
    if (i <= 0) return true;
    if (getStorage('nz_unlock_day', '') === localDayKey()) return true;
    const prev = this.levels[i - 1];
    return !!prev && Number(prev.plays || 0) > 0;
  }

  askUnlockAll(i) {
    const adOff = !(this.cfg && this.cfg.adUnitId);
    this.openDialog({
      kind: 'unlockAll',
      levelIndex: i,
      title: '第 ' + (i + 1) + ' 关还没解锁',
      text: adOff
        ? '要先通关第 ' + i + ' 关才会解锁。正常情况下看 3 次激励视频可以解锁今日全部关卡，但广告位还没开通，本次先免费解锁。'
        : '要先通关第 ' + i + ' 关。也可以看 3 次激励视频，解锁今日全部关卡。',
      ok: adOff ? '免费解锁' : '看 3 次广告'
    });
  }

  showToast(text) {
    this.toast = { text: String(text || ''), until: Date.now() + 2200 };
    this.draw();
  }

  unlockAllToday() {
    setStorage('nz_unlock_day', localDayKey());
    this.showToast('今日全部关卡已解锁');
  }

  // 看 3 次广告解锁今日全部关卡；广告位没配就直接开（避免卡死流程）
  startUnlockAds() {
    if (!(this.cfg && this.cfg.adUnitId)) return this.unlockAllToday();
    let count = 0;
    const next = () => {
      if (count >= 3) return this.unlockAllToday();
      if (typeof tt.createRewardedVideoAd !== 'function') return this.unlockAllToday();
      let ad;
      try { ad = tt.createRewardedVideoAd({ adUnitId: this.cfg.adUnitId }); } catch (e) { return this.unlockAllToday(); }
      const onClose = res => {
        try { ad.offClose(onClose); } catch (e) {}
        if (res && res.isEnded) {
          count++;
          this.showToast('已看 ' + count + '/3 次，继续');
          next();
        } else {
          this.showToast('视频没看完，解锁取消');
        }
      };
      ad.onClose(onClose);
      const show = ad.show();
      if (show && show.catch) show.catch(() => ad.load().then(() => ad.show()).catch(() => this.unlockAllToday()));
    };
    next();
  }

  // ---------- 空闲提示：很久没动就给个引导 ----------

  resetIdle() {
    this.idleTip = false;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.idleHideTimer) clearTimeout(this.idleHideTimer);
    this.idleTimer = setTimeout(() => {
      if (this.state && !this.result && !this.busy && !this.dialog) {
        this.idleTip = true;
        this.draw();
        this.idleHideTimer = setTimeout(() => { this.idleTip = false; this.draw(); }, 9000);
      }
    }, 20000);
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

  // 真正的视觉居中：用 alphabetic 基线 + 0.36em 补偿（CJK 字形中心约在基线上方 0.36em）
  textM(str, cx, cy, size, color, align, weight, vOff) {
    const off = vOff == null ? 0.36 : vOff;
    ctx.fillStyle = color || C.text;
    ctx.font = (weight || 'normal') + ' ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(str), cx, cy + size * off);
  }

  // 两个字的按钮，用全角空格把字撑开，别在按钮里挤成一小坨
  fitLabel(label, w, size) {
    const s = String(label == null ? '' : label);
    if (s.length === 2 && w >= size * 3.6 && /^[\u4e00-\u9fa5]{2}$/.test(s)) {
      return s[0] + '\u3000' + s[1];
    }
    return s;
  }

  // 游戏字：重字重 + 深色描边 + 立体投影 + 竖向渐变，做出「贴纸/糖果字」的观感
  gameText(str, cx, cy, size, o) {
    o = o || {};
    const fam = o.family || '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    const y = cy + size * (o.vOff == null ? 0.36 : o.vOff);
    ctx.save();
    ctx.font = (o.italic ? 'italic ' : '') + (o.weight || 900) + ' ' + size + 'px ' + fam;
    ctx.textAlign = o.align || 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    // 外投影
    if (o.shadow !== false) {
      ctx.shadowColor = o.shadowColor || 'rgba(4,10,20,.55)';
      ctx.shadowBlur = o.shadowBlur == null ? Math.max(3, size * 0.34) : o.shadowBlur;
      ctx.shadowOffsetY = o.shadowY == null ? Math.max(1.5, size * 0.14) : o.shadowY;
    }
    // 描边（先描边再填充，边缘更厚更干净）
    if (o.stroke) {
      ctx.lineWidth = o.stroke;
      ctx.strokeStyle = o.strokeColor || 'rgba(8,18,32,.92)';
      ctx.strokeText(String(str), cx, y);
    }
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    if (o.color) {
      ctx.fillStyle = o.color;
    } else {
      const g = ctx.createLinearGradient(0, y - size * 0.80, 0, y + size * 0.16);
      g.addColorStop(0, o.fillTop || '#ffffff');
      g.addColorStop(0.55, o.fillMid || o.fillTop || '#ffffff');
      g.addColorStop(1, o.fillBottom || '#ffd75e');
      ctx.fillStyle = g;
    }
    ctx.fillText(String(str), cx, y);
    // 顶部高光：错 1px 的浅色副本，像刻出来一样
    if (o.emboss) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = o.embossColor || 'rgba(255,255,255,.85)';
      ctx.fillText(String(str), cx, y - Math.max(1, size * 0.06));
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // 闯关小游戏风格立体按钮：底部厚边 + 渐变面 + 顶部高光 + 外投影，文字严格上下左右居中
  chunkyBtn(x, y, w, h, label, o) {
    const opt = o || {};
    const r = opt.radius == null ? Math.min(20, Math.max(10, h * 0.32)) : opt.radius;
    const edge = opt.edge == null ? Math.max(4, Math.round(h * 0.14)) : opt.edge;
    const face = h - edge;
    // 外投影：让按钮离开背景，不再像贴在纸上的色块
    if (opt.shadow !== false) {
      ctx.save();
      ctx.shadowColor = 'rgba(2,8,18,.45)';
      ctx.shadowBlur = opt.shadowBlur == null ? 8 : opt.shadowBlur;
      ctx.shadowOffsetY = opt.shadowY == null ? 4 : opt.shadowY;
      this.fillRound(x, y + edge, w, face, r, 'rgba(4,10,20,.75)');
      ctx.restore();
    } else if (edge > 0) {
      this.fillRound(x, y + edge, w, face, r, opt.edgeFill || 'rgba(6,12,22,.55)');
    }
    const g = ctx.createLinearGradient(x, y, x, y + face);
    const top = opt.top || '#ffe27a';
    const bottom = opt.bottom || '#f2a92c';
    g.addColorStop(0, top);
    g.addColorStop(0.46, opt.mid || top);
    g.addColorStop(1, bottom);
    this.fillRound(x, y, w, face, r, g);
    if (opt.gloss !== false) {
      const gh = Math.max(6, face * 0.46);
      const gg = ctx.createLinearGradient(x, y, x, y + gh);
      gg.addColorStop(0, 'rgba(255,255,255,.46)');
      gg.addColorStop(0.7, 'rgba(255,255,255,.14)');
      gg.addColorStop(1, 'rgba(255,255,255,0)');
      this.fillRound(x + 4, y + 3, w - 8, gh, Math.max(6, r - 4), gg);
    }
    if (opt.stroke !== false) this.strokeRound(x, y, w, face, r, opt.strokeColor || 'rgba(255,255,255,.90)', opt.lw || 2);
    // 底部内侧压暗，按钮才有体积感
    const dh = Math.max(5, face * 0.30);
    const dg = ctx.createLinearGradient(x, y + face - dh, x, y + face);
    dg.addColorStop(0, 'rgba(0,0,0,0)');
    dg.addColorStop(1, 'rgba(0,0,0,.20)');
    this.fillRound(x + 2, y + face - dh, w - 4, dh, Math.max(5, r - 2), dg);
    const lblSize = opt.size || 14;
    const ink = opt.color || C.ink;
    // 浅色字用深描边、深色字用浅描边，贴纸感才立得住
    const lightInk = /^#f|^#e|^#d|^rgba?\(2[0-5][0-9]/.test(String(ink).toLowerCase()) || ink === C.text;
    this.gameText(this.fitLabel(label, w, lblSize), x + w / 2, y + face / 2 + (opt.textDY || 0), lblSize, {
      color: ink,
      weight: 900,
      stroke: opt.textStroke == null ? Math.max(0, lblSize * (lightInk ? 0.16 : 0.05)) : opt.textStroke,
      strokeColor: opt.textStrokeColor || (lightInk ? 'rgba(6,18,34,.78)' : 'rgba(255,246,220,.32)'),
      shadowColor: opt.textShadowColor || 'rgba(4,12,24,.40)',
      shadowBlur: Math.max(1, lblSize * 0.14),
      shadowY: Math.max(1, lblSize * 0.08),
      emboss: opt.emboss === true
    });
  }

  // 小圆钮/圆角钮上的单字：严格居中
  glyphBtn(x, y, d, glyph, o) {
    const opt = o || {};
    const r = opt.radius ? Math.min(d / 2, opt.radius) : (opt.round === false ? d * 0.3 : d / 2);
    const g = ctx.createLinearGradient(x, y, x, y + d);
    g.addColorStop(0, opt.f1 || 'rgba(255,255,255,.22)');
    g.addColorStop(1, opt.f2 || 'rgba(255,255,255,.10)');
    ctx.save();
    ctx.shadowColor = 'rgba(2,8,18,.45)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;
    this.fillRound(x, y + 3, d, d, r, 'rgba(4,10,20,.75)');
    ctx.restore();
    this.fillRound(x, y, d, d, r, g);
    if (opt.gloss !== false) {
      const gg = ctx.createLinearGradient(x, y, x, y + d * 0.5);
      gg.addColorStop(0, 'rgba(255,255,255,.40)');
      gg.addColorStop(1, 'rgba(255,255,255,0)');
      this.fillRound(x + 3, y + 3, d - 6, d * 0.44, Math.max(4, r - 3), gg);
    }
    this.strokeRound(x, y, d, d, r, opt.stroke || opt.strokeColor || 'rgba(255,255,255,.8)', opt.lw || 2);
    if (typeof opt.icon === 'function') {
      opt.icon(x + d / 2, y + d / 2, d * 0.50, opt.color || C.ink);
    } else {
      this.gameText(glyph, x + d / 2, y + d / 2 - 1, opt.size || Math.round(d * 0.44), {
        color: opt.color || C.ink,
        weight: 900,
        stroke: Math.max(0, (opt.size || Math.round(d * 0.44)) * 0.12),
        strokeColor: 'rgba(255,255,255,.5)',
        shadowColor: 'rgba(20,10,0,.35)',
        shadowBlur: 2,
        shadowY: 1
      });
    }
  }

  // 三个功能钮的手绘图标（不用文字，字太小认不出）
  drawToolIcon(kind, cx, cy, s, col) {
    ctx.save();
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.8, s * 0.16);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (kind === 'podium') {
      // 领奖台：三根高低柱 + 顶部一颗星
      const bw = s * 0.26, gapx = s * 0.10;
      const baseY = cy + s * 0.42;
      const hs = [s * 0.42, s * 0.66, s * 0.54];
      for (let k = 0; k < 3; k++) {
        const bx = cx - (bw * 1.5 + gapx) + k * (bw + gapx);
        this.fillRound(bx, baseY - hs[k], bw, hs[k], bw * 0.32, col);
      }
      // 星
      const sy = cy - s * 0.44, r1 = s * 0.18, r2 = s * 0.08;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const ang = -Math.PI / 2 + k * Math.PI / 5;
        const rr = k % 2 === 0 ? r1 : r2;
        const px = cx + Math.cos(ang) * rr, py = sy + Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'note') {
      // 抖音 logo：音符做青/洋红错位，再压一层白，近似官方标的双色重影
      const drawNote = (dx, dy, fill) => {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.fillStyle = fill;
        const headX = cx - s * 0.16, headY = cy + s * 0.26;
        ctx.beginPath();
        ctx.ellipse(headX, headY, s * 0.21, s * 0.16, -0.35, 0, Math.PI * 2);
        ctx.fill();
        this.fillRound(cx + s * 0.02, cy - s * 0.44, s * 0.11, s * 0.72, s * 0.05, fill);
        ctx.beginPath();
        ctx.moveTo(cx + s * 0.10, cy - s * 0.44);
        ctx.quadraticCurveTo(cx + s * 0.52, cy - s * 0.30, cx + s * 0.34, cy + s * 0.02);
        ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.18, cx + s * 0.10, cy - s * 0.20);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawNote(-s * 0.11, -s * 0.08, '#25F4EE');
      drawNote(s * 0.11, s * 0.08, '#FE2C55');
      drawNote(0, 0, '#ffffff');
    } else if (kind === 'home') {
      // 桌面：显示器轮廓 + 支架
      const mw = s * 0.94, mh = s * 0.64;
      const mx = cx - mw / 2, my = cy - s * 0.42;
      this.strokeRound(mx, my, mw, mh, s * 0.11, col, Math.max(2, s * 0.15));
      this.fillRound(cx - s * 0.05, my + mh, s * 0.10, s * 0.16, s * 0.03, col);
      this.fillRound(cx - s * 0.24, my + mh + s * 0.15, s * 0.48, s * 0.09, s * 0.045, col);
    }
    ctx.restore();
  }

  ellipsis(str, maxWidth, size) {
    const s = String(str || '');
    ctx.font = 'bold ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    if (ctx.measureText(s).width <= maxWidth) return s;
    let out = s;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) out = out.slice(0, -1);
    return out + '…';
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

  cartoonPanel(x, y, w, h, r, fill, stroke) {
    ctx.save();
    ctx.shadowColor = 'rgba(9,4,28,.45)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    this.fillRound(x, y + 3, w, h, r, 'rgba(16,7,42,.55)');
    ctx.restore();
    this.fillRound(x, y, w, h, r, fill || 'rgba(54,35,112,.94)');
    this.strokeRound(x, y, w, h, r, stroke || 'rgba(255,255,255,.34)', 2);
    this.strokeRound(x + 3, y + 3, w - 6, h - 6, Math.max(2, r - 3), 'rgba(255,255,255,.10)', 1);
  }

  pill(x, y, w, h, label, opts) {
    const o = opts || {};
    this.fillRound(x, y, w, h, h / 2, o.fill || C.gold);
    this.strokeRound(x, y, w, h, h / 2, o.stroke || 'rgba(255,255,255,.72)', o.lw || 2);
    this.textM(label, x + w / 2, y + h / 2, o.size || 12, o.color || C.ink, 'center', 'bold');
  }

  iconBubble(x, y, d, icon, opts) {
    const o = opts || {};
    this.fillRound(x, y + 3, d, d, d / 2, 'rgba(16,7,42,.42)');
    this.fillRound(x, y, d, d, d / 2, o.fill || 'rgba(255,255,255,.14)');
    this.strokeRound(x, y, d, d, d / 2, o.stroke || 'rgba(255,255,255,.34)', 2);
    this.textM(icon, x + d / 2, y + d / 2, o.iconSize || 18, o.color || C.text, 'center', 'bold', 0.5);
  }

  // 背景：深色行情屏，虚化的 K 线剪影 + 均线光带，不再是紫色底
  theme() { return STYLES[clamp((this.styleId || 1) - 1, 0, STYLES.length - 1)]; }

  drawBackground() {
    const W = this.W, H = this.H;
    const T = this.theme();
    const seedRnd = (s) => { let x = s; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; };

    if (T.key === 'neon') {
      const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#050a12'); g.addColorStop(0.5, '#061019'); g.addColorStop(1, '#03060b');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(W * 0.8, H * 0.12, 8, W * 0.8, H * 0.12, W * 0.9);
      glow.addColorStop(0, 'rgba(64,224,255,.20)'); glow.addColorStop(0.55, 'rgba(20,90,140,.07)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      // 细网格
      ctx.strokeStyle = 'rgba(64,224,255,.06)'; ctx.lineWidth = 1;
      for (let i = 0; i <= 12; i++) { const x = W * i / 12; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let i = 0; i <= 18; i++) { const y = H * i / 18; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      // 屏幕扫描线
      for (let y = 0; y < H; y += 3) { ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(0, y, W, 1); }
      // K 线剪影
      const rnd = seedRnd(70211);
      const bars = 40, bw = W / bars;
      let price = H * 0.55;
      ctx.save(); ctx.shadowColor = 'rgba(64,224,255,.5)'; ctx.shadowBlur = 14;
      for (let i = 0; i < bars; i++) {
        price = clamp(price + (rnd() - 0.48) * H * 0.026, H * 0.3, H * 0.78);
        const hh = H * (0.02 + rnd() * 0.05);
        const x = i * bw + bw * 0.25, body = bw * 0.45;
        const up = rnd() > 0.45;
        ctx.fillStyle = up ? 'rgba(64,224,255,.10)' : 'rgba(255,90,150,.085)';
        ctx.fillRect(x, price, body, hh);
        ctx.strokeStyle = up ? 'rgba(64,224,255,.06)' : 'rgba(255,90,150,.05)';
        ctx.beginPath(); ctx.moveTo(x + body / 2, price - hh * 0.4); ctx.lineTo(x + body / 2, price + hh * 1.3); ctx.stroke();
      }
      ctx.restore();
      const fade = ctx.createLinearGradient(0, H * 0.5, 0, H);
      fade.addColorStop(0, 'rgba(3,6,11,0)'); fade.addColorStop(1, 'rgba(3,6,11,.86)');
      ctx.fillStyle = fade; ctx.fillRect(0, H * 0.5, W, H * 0.5);
    } else if (T.key === 'candy') {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#10303c'); g.addColorStop(0.55, '#16303f'); g.addColorStop(1, '#0c1f2b');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const blob = (cx, cy, r, col) => {
        const gg = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        gg.addColorStop(0, col); gg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      };
      blob(W * 0.15, H * 0.10, W * 0.55, 'rgba(255,196,86,.28)');
      blob(W * 0.88, H * 0.28, W * 0.5, 'rgba(255,120,180,.22)');
      blob(W * 0.4, H * 0.92, W * 0.7, 'rgba(60,220,190,.16)');
      // 糖果斜纹
      ctx.save(); ctx.globalAlpha = 0.028; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10;
      for (let i = -H; i < W + H; i += 54) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke(); }
      ctx.restore();
    } else if (T.key === 'metal') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#191c20'); g.addColorStop(0.5, '#131518'); g.addColorStop(1, '#0e1012');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // 拉丝
      for (let x = 0; x < W; x += 2) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.012 + Math.abs(Math.sin(x * 0.7)) * 0.012) + ')';
        ctx.fillRect(x, 0, 1, H);
      }
      // 危险警示斜纹（很淡）
      ctx.save(); ctx.globalAlpha = 0.04; ctx.fillStyle = '#ffb02e';
      for (let i = -H; i < W + H; i += 34) { ctx.save(); ctx.translate(i, 0); ctx.rotate(0.42); ctx.fillRect(0, 0, 12, H * 1.6); ctx.restore(); }
      ctx.restore();
      // 四角准星
      ctx.strokeStyle = 'rgba(255,176,46,.45)'; ctx.lineWidth = 2;
      const c = 16, m = 10;
      [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, y, sx, sy]) => {
        ctx.beginPath(); ctx.moveTo(x, y + sy * c); ctx.lineTo(x, y); ctx.lineTo(x + sx * c, y); ctx.stroke();
      });
      const fade = ctx.createLinearGradient(0, H * 0.62, 0, H);
      fade.addColorStop(0, 'rgba(8,10,12,0)'); fade.addColorStop(1, 'rgba(8,10,12,.9)');
      ctx.fillStyle = fade; ctx.fillRect(0, H * 0.62, W, H * 0.38);
    } else if (T.key === 'ink') {
      ctx.fillStyle = '#efe7d7'; ctx.fillRect(0, 0, W, H);
      // 宣纸纹理
      const rnd = seedRnd(9901);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = 'rgba(120,100,74,' + (0.02 + rnd() * 0.05) + ')';
        ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1);
      }
      // 墨晕
      const wash = (cx, cy, r, a) => {
        const gg = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        gg.addColorStop(0, 'rgba(48,42,34,' + a + ')'); gg.addColorStop(0.6, 'rgba(48,42,34,' + a * 0.35 + ')'); gg.addColorStop(1, 'rgba(48,42,34,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      };
      wash(W * 0.08, H * 0.14, W * 0.5, 0.10);
      wash(W * 0.95, H * 0.72, W * 0.55, 0.08);
      // 淡墨远山
      ctx.fillStyle = 'rgba(48,42,34,.07)';
      ctx.beginPath(); ctx.moveTo(0, H * 0.82);
      for (let i = 0; i <= 10; i++) ctx.lineTo(W * i / 10, H * (0.78 - Math.sin(i * 0.9) * 0.03));
      ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
      // 朱砂印章
      const sx = W - 54, sy = 26, ss = 30;
      ctx.fillStyle = 'rgba(193,64,44,.85)';
      this.roundRect(sx, sy, ss, ss, 4); ctx.fill();
      ctx.fillStyle = 'rgba(253,247,234,.92)';
      ctx.font = 'bold 15px "KaiTi","Songti SC",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('牛', sx + ss / 2, sy + ss / 2 + 1);
      ctx.textBaseline = 'top';
    } else {
      const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
      g.addColorStop(0, '#0b2027'); g.addColorStop(0.5, '#0d2730'); g.addColorStop(1, '#08181f');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const blob = (cx, cy, r, col) => {
        const gg = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        gg.addColorStop(0, col); gg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      };
      blob(W * 0.2, H * 0.12, W * 0.75, 'rgba(120,240,210,.20)');
      blob(W * 0.9, H * 0.55, W * 0.6, 'rgba(90,160,255,.14)');
      blob(W * 0.35, H * 0.95, W * 0.7, 'rgba(255,190,120,.10)');
      // 细细的光弧
      ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath(); ctx.arc(W * 0.15, H * 0.15, W * (0.5 + i * 0.18), 0, Math.PI * 0.9); ctx.stroke();
      }
      const fade = ctx.createLinearGradient(0, H * 0.6, 0, H);
      fade.addColorStop(0, 'rgba(6,16,20,0)'); fade.addColorStop(1, 'rgba(6,16,20,.75)');
      ctx.fillStyle = fade; ctx.fillRect(0, H * 0.6, W, H * 0.4);
    }
  }

  draw() {
    const W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    this.drawBackground();

    this.hit = {};
    if (this.scene === 'start') {
      this.drawStart();
    } else if (this.scene === 'rank') {
      this.drawRankPage();
    } else if (this.scene === 'select' || !this.state) {
      this.drawSelect();
    } else {
      this.drawPlay();
    }

    if (this.idleTip && this.state && !this.result && this.scene === 'play') this.drawIdleTip();
    if (this.toast && Date.now() < this.toast.until) {
      const tw = Math.min(W - 60, 250);
      this.fillRound((W - tw) / 2, H - 132, tw, 26, 12, 'rgba(3,7,12,.94)');
      this.strokeRound((W - tw) / 2, H - 132, tw, 26, 12, 'rgba(255,255,255,.28)', 1);
      this.text(this.toast.text, W / 2, H - 125, 10, C.text, 'center');
    }
    if (this.error) this.drawError();
    if (this.busy && !this.state && !this.error) this.drawLoading();
    if (this.sidebar && this.sidebar.show) this.drawSidebar();
    if (this.settings) this.drawSettings();
    if (this.dialog) this.drawDialog();
  }

  // ---------- 选关页 ----------
  // 当前该打的关卡：第一个「已解锁且还没通关」的关；全通关则停在最后一关
  currentLevelIndex() {
    const n = this.levels.length;
    for (let i = 0; i < n; i++) {
      if (!this.levelUnlocked(i)) continue;
      if (Number(this.levels[i].plays || 0) <= 0) return i;
    }
    return Math.max(0, n - 1);
  }

  // 单关阶梯行：立体关卡按钮（左关号 + 关名星级 + 右状态），文字全部居中
  // 关卡名 4–20 字：先试单行，放不下改两行，超长末行省略
  wrapName(str, availW, size, weight, family, maxLines) {
    const mx = maxLines || 2;
    ctx.font = weight + ' ' + size + 'px ' + family;
    const s = String(str);
    if (ctx.measureText(s).width <= availW) return [s];
    const lines = [];
    let cur = '';
    for (const ch of s) {
      if (cur && ctx.measureText(cur + ch).width > availW) { lines.push(cur); cur = ch; }
      else cur += ch;
    }
    if (cur) lines.push(cur);
    if (lines.length <= mx) return lines;
    const out = lines.slice(0, mx);
    let last = out[mx - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > availW) last = last.slice(0, -1);
    out[mx - 1] = last + '…';
    return out;
  }

  drawChip(cx, cy, w, h, state, label, T) {
    const c = T.card.chip;
    const mode = c.mode;
    const col = c.col[state] || c.col.done;
    if (mode === 'bracket') {
      ctx.strokeStyle = col; ctx.lineWidth = 1.6;
      const x0 = cx - w / 2, y0 = cy - h / 2;
      ctx.beginPath(); ctx.moveTo(x0 + 5, y0); ctx.lineTo(x0, y0); ctx.lineTo(x0, y0 + h); ctx.lineTo(x0 + 5, y0 + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0 + w - 5, y0); ctx.lineTo(x0 + w, y0); ctx.lineTo(x0 + w, y0 + h); ctx.lineTo(x0 + w - 5, y0 + h); ctx.stroke();
      this.textM(label, cx, cy, 8.5, col, 'center', 'bold', 0.6);
    } else if (mode === 'candy') {
      this.fillRound(cx - w / 2, cy - h / 2, w, h, h / 2, c.bg[state]);
      this.strokeRound(cx - w / 2, cy - h / 2, w, h, h / 2, 'rgba(255,255,255,.35)', 1);
      this.textM(label, cx, cy, 9, col, 'center', 'bold', 0.4);
    } else if (mode === 'tag') {
      this.fillRound(cx - w / 2, cy - h / 2, w, h, 2, 'rgba(0,0,0,.28)');
      this.strokeRound(cx - w / 2, cy - h / 2, w, h, 2, col, 1);
      this.textM(label, cx, cy, 8.5, col, 'center', 'bold', 0.5);
    } else if (mode === 'seal') {
      this.fillRound(cx - w / 2, cy - h / 2, w, h, 2, c.bg[state]);
      this.textM(label, cx, cy, 9, col, 'center', 'bold', 0.5);
    } else {
      this.textM(label, cx, cy, 9, col, 'center', 'bold', 0.7);
    }
  }

  drawLevelRow(x, y, w, h, l, i, cur) {
    const T = this.theme();
    const locked = !this.levelUnlocked(i);
    const done = Number(l.plays || 0) > 0;
    const state = done ? 'done' : (locked ? 'locked' : 'cur');
    const isCur = state === 'cur' && !done;
    const stars = Number(l.bestStars || 0);
    const edge = T.card.edge;
    const face = h - edge;
    const r = Math.min(T.card.r, face / 2 - 2);

    // 底座（厚底/投影）
    if (edge > 0) this.fillRound(x, y + edge, w, face, r, 'rgba(0,0,0,.55)');
    else this.fillRound(x, y + 3, w, face, r, 'rgba(0,0,0,.30)');

    const fs = T.card.fill[state];
    const g = ctx.createLinearGradient(x, y, x, y + face);
    g.addColorStop(0, fs[0]); g.addColorStop(1, fs[1]);
    ctx.save();
    if (state === 'cur' && T.card.glow.cur) { ctx.shadowColor = T.accent; ctx.shadowBlur = T.card.glow.cur; }
    this.fillRound(x, y, w, face, r, g);
    ctx.restore();
    if (T.card.gloss) {
      const gh = Math.max(8, face * 0.42);
      const gg = ctx.createLinearGradient(x, y, x, y + gh);
      gg.addColorStop(0, 'rgba(255,255,255,.45)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
      this.fillRound(x + 3, y + 3, w - 6, gh, Math.max(6, r - 3), gg);
    }
    this.strokeRound(x, y, w, face, r, T.card.stroke[state], T.card.lw);

    // ---- 文字块：关名（1–2 行）+ 星级，整体居中；关号字面高度 = 整块高度 ----
    const padL = x + 12, slotR = x + 60;
    const tx = x + 68;
    const availW = w - (tx - x) - 8;
    const nameStr = String(l.name || ('第 ' + (i + 1) + ' 关'));
    const family = '"PingFang SC","Microsoft YaHei",sans-serif';
    // 字号自适应：4 字用大字，20 字自动收到小字塞进两行
    let ns2 = 14, lines = null, fbSize = 9.5, fbLines = null;
    for (const sz of [14, 13, 12, 11, 10.5, 10, 9.5]) {
      const r = this.wrapName(nameStr, availW, sz, 900, family);
      const cut = r.join('').indexOf('…') >= 0;
      fbSize = sz; fbLines = r;
      if (!cut) { ns2 = sz; lines = r; break; }
    }
    if (!lines) { ns2 = fbSize; lines = fbLines; }
    const lineH = ns2 * 1.14;
    const starSize = 9.5;
    const starH = starSize + 4;
    const blockH = lines.length * lineH + starH;
    const bottomReserve = 22;
    const textTop = y + Math.max(4, (face - bottomReserve - blockH) / 2 + 1);
    const blockBottom = textTop + blockH;

    // 关号：按墨迹实测对齐（名字上限 = 第一行字面顶，下限 = 星级字面底）
    const nameInkTop = textTop + lineH * 0.5 - 0.42 * ns2;
    const starCy = textTop + lines.length * lineH + starH / 2 - 1;
    const inkTop = nameInkTop, inkBottom = starCy + 0.36 * starSize;
    const numCy = (inkTop + inkBottom) / 2;
    const slotW = slotR - padL;
    if (locked) {
      this.textM('🔒', (padL + slotR) / 2, numCy, 15, 'rgba(255,255,255,.38)', 'center', 'normal', 0.5);
    } else {
      const numStr = String(i + 1);
      let ns = Math.min(Math.round((inkBottom - inkTop) / 0.72), Math.round(face * 0.66));
      ctx.font = T.num.weight + ' ' + ns + 'px ' + T.num.family;
      let nw = ctx.measureText(numStr).width * 1.06;
      if (nw > slotW) { ns = Math.max(16, Math.floor(ns * slotW / nw)); nw = ctx.measureText(numStr).width * 1.06; }
      ctx.save();
      if (T.num.glowBlur) { ctx.shadowColor = T.num.glow; ctx.shadowBlur = T.num.glowBlur; }
      ctx.translate(slotR - nw / 2, numCy);
      if (T.num.skew) ctx.transform(1, 0, T.num.skew, 1, 0, 0);
      const fillC = T.num.fill[state];
      this.gameText(numStr, 0, 0, ns, {
        italic: false, weight: T.num.weight, family: T.num.family,
        stroke: T.num.stroke, strokeColor: T.num.strokeCol ? T.num.strokeCol[state] : null,
        fillTop: fillC[0], fillMid: null, fillBottom: fillC[1],
        shadowColor: T.key === 'ink' ? 'rgba(0,0,0,0)' : 'rgba(2,8,18,.5)', shadowBlur: 4, shadowY: 2
      });
      ctx.restore();
    }

    // 关名
    const nameCol = T.card.nameCol[state];
    const nameStroke = T.key === 'candy' ? (isCur ? 2.2 : 1.8) : (T.key === 'ink' ? 0 : 1.1);
    const nameStrokeCol = isCur
      ? (T.key === 'candy' ? 'rgba(255,250,232,.75)' : 'rgba(8,18,32,.45)')
      : (T.key === 'ink' ? null : 'rgba(6,14,24,.6)');
    lines.forEach((ln, k) => {
      const ly = textTop + lineH * (k + 0.5);
      this.gameText(ln, tx, ly, ns2, {
        align: 'left', color: nameCol, weight: 900, stroke: nameStroke, strokeColor: nameStrokeCol,
        fillTop: null, shadowBlur: 2, shadowY: 1, shadowColor: 'rgba(0,0,0,.35)'
      });
    });

    // 星级
    const starEmpty = T.key === 'ink' ? 'rgba(43,38,32,.22)' : 'rgba(255,255,255,.22)';
    let sx = tx;
    for (let k = 0; k < 5; k++) {
      this.textM(k < stars ? '★' : '☆', sx, starCy, starSize,
        k < stars ? (isCur ? (T.key === 'candy' ? '#7a4a00' : T.accent) : (T.key === 'ink' ? '#c9a24a' : C.gold)) : starEmpty,
        'left', 'bold');
      sx += starSize + 1.2;
    }
    this.hit['lv:' + l.id] = { x, y, w, h };

    // 底部：左首次收益 / 解锁条件，右状态胶囊
    const chipW = 44, chipH = 16;
    const chipCx = x + w - 10 - chipW / 2, chipCy = y + face - 9 - chipH / 2;
    const label = locked ? '未解锁' : (done ? '已通关' : '开始');
    const by = chipCy;

    if (locked) {
      this.textM('通关第 ' + i + ' 关解锁', x + 12, by, 8, T.muted, 'left');
    } else if (l.firstReturn != null) {
      const first = l.firstReturn;
      this.textM('首次 ' + (first >= 0 ? '+' : '') + fmt(first) + '%', x + 12, by, 8.5,
        isCur ? (T.key === 'candy' ? 'rgba(70,40,0,.85)' : T.accent) : (first >= 0 ? 'rgba(255,139,150,.92)' : 'rgba(120,200,255,.92)'),
        'left', 'bold');
    }
    this.drawChip(chipCx, chipCy, chipW, chipH, state, label, T);
  }

  drawSelect() {
    const W = this.W, H = this.H;
    const T = this.theme();
    this.drawHeader(true);

    const sum = this.summary || {};
    const cash = Number(sum.cash || 10000);
    const pnl = Number(sum.totalPnl || 0);
    const pct = Number(sum.totalReturnPct || 0);
    const stars = Number(sum.totalStars || 0);
    let y = this.topPad + 50;

    // 资产条
    const barH = 66;
    this.fillRound(14, y + 4, W - 28, barH, T.key === 'metal' ? 4 : 18, 'rgba(3,8,16,.35)');
    const bg = ctx.createLinearGradient(14, y, 14, y + barH);
    bg.addColorStop(0, T.bar.top);
    bg.addColorStop(1, T.bar.bottom);
    this.fillRound(14, y, W - 28, barH, T.key === 'metal' ? 4 : 18, bg);
    this.strokeRound(14, y, W - 28, barH, T.key === 'metal' ? 4 : 18, T.bar.stroke, 1.4);
    const inkTxt = T.key === 'ink' ? '#4a3d2e' : 'rgba(255,255,255,.72)';
    this.fillRound(26, y + 8, 60, 14, 7, T.key === 'ink' ? 'rgba(43,38,32,.10)' : 'rgba(255,255,255,.12)');
    this.textM('总资产', 56, y + 15, 8, inkTxt, 'center', 'bold');
    this.textM(fmt(cash), 26, y + 34, 23, T.key === 'ink' ? '#b8371f' : C.gold, 'left', 'bold');
    this.fillRound(26, y + 48, 92, 14, 7, T.key === 'ink' ? 'rgba(43,38,32,.07)' : 'rgba(255,216,77,.14)');
    this.textM('累计星级 ' + stars + '★', 72, y + 55, 8, T.key === 'ink' ? '#7a6a4a' : 'rgba(255,216,77,.95)', 'center', 'bold');
    this.textM((pct >= 0 ? '+' : '') + fmt(pct) + '%', W - 26, y + 24, 21, pct >= 0 ? C.red : C.green, 'right', 'bold');
    this.textM('累计收益率', W - 26, y + 42, 7.5, T.muted, 'right');
    this.textM((pnl >= 0 ? '+' : '') + fmt(pnl) + ' 元 · ' + (sum.runs || 0) + ' 次', W - 26, y + 56, 7.5,
      inkTxt, 'right', 'bold');
    y += barH + 10;

    // 模式双 pill
    const halfPill = (W - 28 - 8) / 2;
    this.fillRound(14, y, halfPill, 24, T.key === 'metal' ? 3 : 12, T.accent);
    this.strokeRound(14, y, halfPill, 24, T.key === 'metal' ? 3 : 12, 'rgba(255,255,255,.9)', 1.6);
    this.textM('K 线模式 · 入门', 14 + halfPill / 2, y + 12, 9.5, T.key === 'candy' ? '#3a1d00' : C.ink, 'center', 'bold');
    this.fillRound(14 + halfPill + 8, y, halfPill, 24, T.key === 'metal' ? 3 : 12, 'rgba(255,255,255,.08)');
    this.strokeRound(14 + halfPill + 8, y, halfPill, 24, T.key === 'metal' ? 3 : 12, 'rgba(255,255,255,.16)', 1.2);
    this.textM('分时模式 · 敬请期待', 14 + halfPill + 8 + halfPill / 2, y + 12, 9.5, T.muted, 'center', 'bold');
    this.hit.modeFuture = { x: 14 + halfPill + 8, y, w: halfPill, h: 24 };
    y += 32;

    const total = this.levels.length || 0;
    const doneCount = this.levels.filter(l => Number(l.plays || 0) > 0).length;
    const cur = this.currentLevelIndex();

    // 进度条 + 「当前关卡」跳转钮
    const jw = 90, jh = 26;
    const barW = W - 28 - jw - 12 - 74;
    this.textM('进度 ' + doneCount + '/' + total, 16, y + jh / 2, 9, T.muted, 'left', 'bold');
    const pbX = 16 + 58, pbW = Math.max(30, barW - 58);
    this.fillRound(pbX, y + jh / 2 - 4, pbW, 8, 4, T.key === 'ink' ? 'rgba(43,38,32,.14)' : 'rgba(255,255,255,.12)');
    if (total > 0) {
      const pg = ctx.createLinearGradient(pbX, 0, pbX + pbW, 0);
      pg.addColorStop(0, T.accent); pg.addColorStop(1, T.key === 'candy' ? '#ff9ec7' : T.accent);
      ctx.save();
      if (T.key !== 'ink') { ctx.shadowColor = T.accent; ctx.shadowBlur = 8; }
      this.fillRound(pbX, y + jh / 2 - 4, Math.max(6, pbW * (doneCount / total)), 8, 4, pg);
      ctx.restore();
    }
    this.chunkyBtn(W - 14 - jw, y, jw, jh, '当前关卡 ' + (cur + 1) + ' >', {
      top: T.btn.top, bottom: T.btn.bottom, edge: T.btn.edge, radius: T.btn.r + 4, size: 9,
      color: T.key === 'ink' ? '#7a2a1c' : T.btn.color, lw: 1.4, strokeColor: T.btn.strokeColor
    });
    this.hit.jumpCurrent = { x: W - 14 - jw - 6, y: y - 5, w: jw + 10, h: jh + 12 };
    y += jh + 8;

    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    this.selectPage = clamp(this.selectPage || 0, 0, totalPages - 1);
    const page = this.selectPage;
    const start = page * perPage;
    const pageLevels = this.levels.slice(start, start + perPage);

    const navY = H - 42;
    const toolH = 60;
    const toolY = navY - toolH - 12;
    const listTop = y;
    const listBottom = toolY - 10;
    const gap = 8;
    const colW = (W - 28 - gap) / 2;
    const rowCount = Math.max(1, Math.ceil(pageLevels.length / 2));
    const cardH = clamp(Math.floor((listBottom - listTop - (rowCount - 1) * gap) / rowCount), 64, 108);
    const topOff = 0;

    pageLevels.forEach((l, k) => {
      const i = start + k;
      const col = k % 2;
      const row = Math.floor(k / 2);
      const cx = 14 + col * (colW + gap);
      const ry = listTop + topOff + row * (cardH + gap);
      this.drawLevelRow(cx, ry, colW, cardH, l, i, cur);
    });

    // 三个功能钮：图标 + 下方小字（配色随主题）
    const trio = {
      neon: [['rgba(64,224,255,.22)', 'rgba(64,224,255,.06)', '#bdf6ff', 'rgba(64,224,255,.75)'],
             ['rgba(255,120,190,.20)', 'rgba(255,120,190,.05)', '#ffd0e8', 'rgba(255,120,190,.70)'],
             ['rgba(160,200,255,.18)', 'rgba(160,200,255,.05)', '#dce9ff', 'rgba(160,200,255,.65)']],
      candy: [['#ffe488', '#e9a52c', '#3a2506', 'rgba(255,255,255,.85)'],
              ['#ffb3d2', '#f0629b', '#4a0f2a', 'rgba(255,255,255,.85)'],
              ['#9fe4ff', '#45a9de', '#062a3a', 'rgba(255,255,255,.85)']],
      metal: [['#3b4046', '#22262b', '#ffd98a', 'rgba(255,176,46,.6)'],
              ['#3b4046', '#22262b', '#ffd0a0', 'rgba(255,140,90,.5)'],
              ['#3b4046', '#22262b', '#c9d3dc', 'rgba(180,200,220,.45)']],
      ink: [['#fdf7ea', '#ece2cd', '#5a4a33', 'rgba(43,38,32,.35)'],
            ['#fdf7ea', '#ecdfd4', '#8f2c1c', 'rgba(193,64,44,.45)'],
            ['#fdf7ea', '#e8e2d2', '#3b332a', 'rgba(43,38,32,.30)']],
      glass: [['rgba(255,255,255,.16)', 'rgba(255,255,255,.06)', 'rgba(255,255,255,.92)', 'rgba(255,255,255,.30)'],
              ['rgba(255,255,255,.16)', 'rgba(255,255,255,.06)', 'rgba(255,255,255,.92)', 'rgba(255,255,255,.30)'],
              ['rgba(255,255,255,.16)', 'rgba(255,255,255,.06)', 'rgba(255,255,255,.92)', 'rgba(255,255,255,.30)']]
    }[T.key];
    const tools = [
      { id: 'board', icon: 'podium', label: '排行榜' },
      { id: 'follow', icon: 'note', label: '关注抖音' },
      { id: 'shortcut', icon: 'home', label: '添加到桌面' }
    ];
    const d = 46, tgap = 12;
    const tw = tools.length * d + (tools.length - 1) * tgap;
    let txx = W - 22 - tw;
    tools.forEach((t, ti) => {
      const tc = trio[ti];
      this.glyphBtn(txx, toolY, d, '', {
        f1: tc[0], f2: tc[1], color: tc[2], strokeColor: tc[3], radius: T.key === 'metal' ? 8 : 23,
        icon: (cx, cy, s, col) => this.drawToolIcon(t.icon, cx, cy, s, col)
      });
      this.textM(t.label, txx + d / 2, toolY + d + 11, 7, T.muted, 'center', 'bold');
      this.hit[t.id] = { x: txx - 5, y: toolY - 5, w: d + 10, h: d + 22 };
      txx += d + tgap;
    });

    // 翻页
    if (totalPages > 1) {
      const bw = 76, bh = 30;
      const cy = navY - 4;
      const pageBtn = (bx, label, on) => this.chunkyBtn(bx, cy, bw, bh, label, {
        top: T.btn.top, bottom: T.btn.bottom, edge: T.btn.edge, radius: T.btn.r + 2,
        size: 10.5, color: on ? (T.key === 'ink' ? '#7a2a1c' : T.btn.color) : (T.key === 'ink' ? 'rgba(43,38,32,.28)' : 'rgba(255,255,255,.32)'),
        strokeColor: T.btn.strokeColor, lw: 1.2
      });
      pageBtn(14, '< 上一页', page > 0);
      if (page > 0) this.hit.pagePrev = { x: 10, y: cy - 4, w: bw + 8, h: bh + 8 };

      this.textM('第 ' + (page + 1) + ' / ' + totalPages + ' 页', W / 2, cy + bh / 2 - 1, 9.5, T.muted, 'center', 'bold');

      pageBtn(W - 14 - bw, '下一页 >', page < totalPages - 1);
      if (page < totalPages - 1) this.hit.pageNext = { x: W - 14 - bw - 4, y: cy - 4, w: bw + 8, h: bh + 8 };
    }
  }

  // ---------- 排行榜页面：首次通关 / 资金 / 星级 / 城市 / 好友 ----------
  openRank(tab) {
    this.scene = 'rank';
    this.board = { tab: tab || 0, scroll: 0 };
    this.rankScroll = 0;
    this.draw();
    this.request('/api/rank').then(r => { this.rank = r; this.draw(); }).catch(() => {});
  }

  boardRows(tab) {
    const r = this.rank || {};
    const b = r.boards || {};
    if (tab === 0) return (b.firstCash || []).map(x => ({
      t: x.nickname, v: fmt(x.cash), s: '首次 ' + (x.firstPct >= 0 ? '+' : '') + fmt(x.firstPct) + '% · ' + (x.stars || 0) + '★', me: x.isMe
    }));
    if (tab === 1) return (b.cash || r.cash || []).map(x => ({
      t: x.nickname, v: fmt(x.cash), s: (x.pnl >= 0 ? '+' : '') + fmt(x.pnl), me: x.isMe
    }));
    if (tab === 2) return (b.stars || r.stars || []).map(x => ({
      t: x.nickname, v: (x.stars || 0) + '★', s: (x.levels || 0) + ' 关满星', me: x.isMe
    }));
    if (tab === 3) return (b.city || []).map(x => ({
      t: x.city, v: fmt(x.cash), s: x.players + ' 位玩家 · 最高 ' + fmt(x.best)
    }));
    return (b.friends || []).map(x => ({
      t: x.nickname, v: fmt(x.cash), s: (x.pnl >= 0 ? '+' : '') + fmt(x.pnl), me: x.isMe
    }));
  }

  drawRankPage() {
    const W = this.W, H = this.H;
    const t = this.topPad;
    const tab = (this.board && this.board.tab) || 0;

    this.chunkyBtn(12, t, 58, 34, '< 返回', {
      top: 'rgba(64,96,134,.98)', bottom: 'rgba(32,52,78,.98)', edge: 4, radius: 13, size: 11,
      color: C.text, strokeColor: 'rgba(255,255,255,.30)', lw: 1.2
    });
    this.hit.rankBack = { x: 8, y: t - 4, w: 66, h: 42 };
    this.gameText('排行榜', 78, t + 17, 17, { align: 'left', fillTop: '#ffffff', fillBottom: '#bfe0ff', stroke: 3.4, strokeColor: 'rgba(8,20,36,.9)' });
    this.text('本周 ' + ((this.rank && this.rank.week) || ''), 78, t + 23, 8, 'rgba(255,255,255,.5)');

    const names = ['首次通关', '资金', '星级', '城市', '好友'];
    const tw = (W - 24 - 6 * 4) / 5;
    names.forEach((n, i) => {
      const tx = 12 + i * (tw + 6);
      const on = i === tab;
      this.fillRound(tx, t + 44, tw, 28, 9, on ? C.gold : 'rgba(255,255,255,.10)');
      if (on) this.strokeRound(tx, t + 44, tw, 28, 9, 'rgba(255,255,255,.85)', 1.6);
      this.textM(n, tx + tw / 2, t + 58, 8.5, on ? C.ink : 'rgba(255,255,255,.7)', 'center', 'bold');
      this.hit['rTab:' + i] = { x: tx, y: t + 40, w: tw, h: 36 };
    });

    const rows = this.boardRows(tab);
    const listTop = t + 80;
    const listBot = H - 58;
    const rowH = 46;
    const viewH = listBot - listTop;
    const maxScroll = Math.max(0, rows.length * rowH - viewH);
    this.rankScroll = clamp(this.rankScroll || 0, 0, maxScroll);

    ctx.save();
    ctx.beginPath();
    ctx.rect(12, listTop, W - 24, viewH);
    ctx.clip();
    if (!rows.length) {
      this.text('还没有数据，先去打一局', W / 2, listTop + viewH / 2 - 6, 11, 'rgba(255,255,255,.5)', 'center');
    }
    rows.forEach((row, i) => {
      const ry = listTop + i * rowH - this.rankScroll;
      if (ry + rowH < listTop - 10 || ry > listBot + 10) return;
      const top3 = i < 3;
      const bgc = row.me ? 'rgba(255,216,77,.16)' : (i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(255,255,255,.075)');
      this.fillRound(12, ry + 3, W - 24, rowH - 6, 12, bgc);
      if (top3) this.strokeRound(12, ry + 3, W - 24, rowH - 6, 12, 'rgba(255,216,77,.35)', 1.2);
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);
      this.text(medal, 30, ry + (top3 ? 12 : 13), top3 ? 15 : 11, top3 ? C.gold : 'rgba(255,255,255,.55)', 'center', 'bold');
      this.text(this.ellipsis(row.t || '股友', W - 190, 12), 46, ry + 8, 12, row.me ? C.gold : C.text, 'left', 'bold');
      this.text(row.s || '', 46, ry + 26, 8, 'rgba(255,255,255,.45)');
      this.text(row.v || '', W - 20, ry + 13, 14, C.gold, 'right', 'bold');
    });
    ctx.restore();

    // 我的排名
    const allRows = rows;
    let mine = -1;
    allRows.forEach((x, i) => { if (x.me) mine = i; });
    const barY = H - 50;
    this.fillRound(12, barY, W - 24, 38, 12, 'rgba(255,216,77,.12)');
    this.strokeRound(12, barY, W - 24, 38, 12, 'rgba(255,216,77,.32)', 1.2);
    if (mine >= 0) {
      this.text('我的排名', 26, barY + 7, 9, 'rgba(255,255,255,.6)');
      this.text('第 ' + (mine + 1) + ' 名 · ' + allRows[mine].v, 26, barY + 20, 11, C.gold, 'left', 'bold');
    } else {
      this.text('本周还没上榜，打一局就上榜', 26, barY + 12, 10, 'rgba(255,255,255,.62)');
    }
    this.text('共 ' + allRows.length + ' 位 · 前 100 名', W - 26, barY + 12, 8, 'rgba(255,255,255,.45)', 'right');
  }

  // 设置：音乐 / 音效 / 版本号
  drawSettings() {
    const W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(3,7,12,.80)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 44, 300);
    const ch = 266;
    const x = (W - cw) / 2, y = (H - ch) / 2;
    this.cartoonPanel(x, y, cw, ch, 20, 'rgba(16,27,46,.98)', 'rgba(255,255,255,.42)');
    this.gameText('设置', W / 2, y + 25, 18, { fillTop: '#ffffff', fillBottom: '#ffd75e', stroke: 3.6, strokeColor: 'rgba(8,20,36,.9)' });

    const rows = [
      { key: 'bgm', label: '背景音乐', on: this.bgmOn },
      { key: 'sfx', label: '游戏音效', on: this.sfxOn }
    ];
    rows.forEach((r, i) => {
      const ry = y + 52 + i * 54;
      this.fillRound(x + 18, ry, cw - 36, 44, 12, 'rgba(255,255,255,.08)');
      this.text(r.label, x + 34, ry + 14, 12, C.text, 'left', 'bold');
      const sw = 46, sx = x + cw - 34 - sw;
      this.fillRound(sx, ry + 11, sw, 22, 11, r.on ? 'rgba(64,214,160,.9)' : 'rgba(255,255,255,.18)');
      ctx.fillStyle = C.white;
      ctx.beginPath();
      ctx.arc(sx + (r.on ? sw - 11 : 11), ry + 22, 9, 0, Math.PI * 2);
      ctx.fill();
      this.hit['set:' + r.key] = { x: sx - 10, y: ry + 2, w: sw + 20, h: 40 };
    });

    this.text('版本 ' + CONFIG.VERSION, x + 18, y + 164, 9, 'rgba(255,255,255,.5)');
    this.text('历史形态训练，仅供娱乐', x + 18, y + 182, 9, 'rgba(255,255,255,.38)');

    this.chunkyBtn(x + 18, y + ch - 54, cw - 36, 38, '关闭', {
      top: '#ffe488', bottom: '#efa11f', edge: 5, radius: 14, size: 13, color: '#2a1a02'
    });
    this.hit.setClose = { x: x + 18, y: y + ch - 54, w: cw - 36, h: 38 };
  }

  drawStart() {
    const W = this.W, H = this.H;
    const t = this.topPad;
    this.text('🐮', W / 2 - 30, t + 24, 54, C.white, 'center');
    this.gameText(CONFIG.GAME_NAME, W / 2, t + 112, 40, {
      fillTop: '#ffffff', fillMid: '#ffe9a8', fillBottom: '#f0a52a',
      stroke: 7, strokeColor: 'rgba(5,14,28,.92)', shadowColor: 'rgba(2,8,18,.55)', shadowBlur: 10, shadowY: 4
    });
    this.text('看 K 线做决策 · 五关闯到底', W / 2, t + 150, 11, 'rgba(255,255,255,.62)', 'center');

    const bx = 40, bw = W - 80, by = H * 0.46;
    this.chunkyBtn(bx, by, bw, 58, '开始游戏', {
      top: '#ffe488', bottom: '#efa11f', edge: 7, radius: 20, size: 20, color: '#2a1a02'
    });
    this.hit.startGame = { x: bx, y: by, w: bw, h: 58 };

    // 健康游戏忠告
    const advice = [
      '健康游戏忠告',
      '抵制不良游戏，拒绝盗版游戏。',
      '注意自我保护，谨防受骗上当。',
      '适度游戏益脑，沉迷游戏伤身。',
      '合理安排时间，享受健康生活。'
    ];
    const py = H - 168;
    this.cartoonPanel(14, py, W - 28, 132, 14, 'rgba(255,255,255,.05)', 'rgba(255,255,255,.14)');
    advice.forEach((line, i) => {
      this.text(line, W / 2, py + 12 + i * 20, i === 0 ? 10 : 9, i === 0 ? 'rgba(255,255,255,.72)' : 'rgba(255,255,255,.45)', 'center', i === 0 ? 'bold' : 'normal');
    });
    this.text('版本 ' + CONFIG.VERSION + ' · 历史形态训练，不构成投资建议', W / 2, H - 26, 8, 'rgba(255,255,255,.35)', 'center');
  }

  // ---------- 选关页 ----------

  drawRecordPanel(x, y, w, h, sum) {
    this.cartoonPanel(x, y, w, h, 14, 'rgba(18,30,50,.94)', 'rgba(255,255,255,.22)');
    this.text('我的战绩', x + 14, y + 8, 9, C.gold, 'left', 'bold');
    this.text('共 ' + (sum.runs || 0) + ' 次投资', x + w - 14, y + 9, 8, 'rgba(255,255,255,.5)', 'right');
    const cellW = (w - 28) / 2;
    const cells = [
      ['最高得分', sum.bestRunPct, sum.bestRunStars],
      ['首次投资得分', sum.firstRunPct, sum.firstRunStars]
    ];
    cells.forEach(([label, pct, stars], i) => {
      const cx = x + 14 + i * cellW;
      if (i) {
        ctx.strokeStyle = 'rgba(255,255,255,.14)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx - 6, y + 26); ctx.lineTo(cx - 6, y + h - 12); ctx.stroke();
      }
      this.text(label, cx, y + 28, 8, 'rgba(255,255,255,.55)');
      const has = pct != null;
      const col = !has ? 'rgba(255,255,255,.35)' : (pct >= 0 ? C.red : C.green);
      this.text(has ? (pct >= 0 ? '+' : '') + fmt(pct) + '%' : '—', cx, y + 40, 19, col, 'left', 'bold');
      this.text('★'.repeat(stars) + '☆'.repeat(5 - stars), cx, y + 66, 9, has ? C.gold : 'rgba(255,255,255,.2)', 'left');
    });
  }


  drawRankPanel(x, y, w, h) {
    this.cartoonPanel(x, y, w, h, 14, 'rgba(18,30,50,.94)', 'rgba(255,255,255,.22)');
    this.text('🏆 资金排行榜', x + 12, y + 9, 11, C.gold, 'left', 'bold');
    this.text('按累计总资产', x + w - 12, y + 10, 8, 'rgba(255,255,255,.45)', 'right');
    const rows = (this.rank.cash || []).slice(0, 3);
    if (!rows.length) {
      this.text('还没有人上榜，来抢第一', x + w / 2, y + h / 2, 10, 'rgba(255,255,255,.5)', 'center');
      return;
    }
    rows.forEach((r, i) => {
      const ry = y + 30 + i * 20;
      const medal = i === 0 ? '①' : i === 1 ? '②' : '③';
      this.text(medal, x + 12, ry, 10, i === 0 ? C.gold : 'rgba(255,255,255,.55)', 'left');
      this.text(this.ellipsis(r.nickname || '玩家', w - 150, 10), x + 28, ry, 10, r.isMe ? C.gold : C.text, 'left');
      this.text(fmt(r.cash), x + w - 74, ry, 10, C.gold, 'right', 'bold');
      this.text((r.pnl >= 0 ? '+' : '') + fmt(r.pnl), x + w - 12, ry, 9, r.pnl >= 0 ? C.red : C.green, 'right');
    });
  }

  drawLevelCard(x, y, w, h, l, i) {
    const stars = Number(l.bestStars || 0);
    const first = l.firstReturn;
    const best = l.bestReturn;
    const done = Number(l.plays || 0) > 0;
    const locked = !this.levelUnlocked(i);
    this.cartoonPanel(x, y, w, h, 13, locked ? 'rgba(10,18,32,.92)' : (done ? 'rgba(24,38,62,.95)' : 'rgba(14,24,40,.92)'), stars > 0 ? 'rgba(255,216,77,.42)' : 'rgba(255,255,255,.20)');
    this.pill(x + 8, y + 8, 42, 17, '第' + (i + 1) + '关', {
      fill: locked ? 'rgba(255,255,255,.10)' : (done ? C.gold : 'rgba(255,255,255,.16)'),
      color: locked ? C.dim : (done ? C.ink : C.text), size: 8
    });
    this.text(this.ellipsis(l.name || '', w - 46, 13), x + 9, y + 28, 13, locked ? C.dim : C.text, 'left', 'bold');
    // 卡片高度会随剩余空间变化，用比例定位，避免撑高后内容挤在上半截
    const starsY = y + Math.round(h * 0.45);
    const metaY = y + Math.round(h * 0.70);
    if (locked) {
      this.text('🔒', x + w - 20, y + Math.round(h * 0.28), 13, 'rgba(255,255,255,.55)');
      this.text('通关上一关后解锁', x + 9, y + Math.round(h * 0.60), 8, 'rgba(255,255,255,.42)');
      this.hit['lv:' + l.id] = { x, y, w, h };
      return;
    }
    let sx = x + 9;
    for (let k = 0; k < 5; k++) {
      this.text(k < stars ? '★' : '☆', sx, starsY, 14, k < stars ? C.gold : 'rgba(255,255,255,.22)', 'left', 'bold');
      sx += 15;
    }
    this.text('首次 ' + (first == null ? '—' : (first >= 0 ? '+' : '') + fmt(first) + '%'), x + 9, metaY, 8, 'rgba(255,255,255,.55)');
    const last = l.lastReturn;
    const lastCol = last == null ? 'rgba(255,255,255,.4)' : (last >= 0 ? '#ff8b96' : '#5fe3bf');
    this.text('最近 ' + (last == null ? '—' : (last >= 0 ? '+' : '') + fmt(last) + '%'), x + w - 9, metaY, 8, lastCol, 'right');
    if (done) this.text('已通关 · 重玩耗 1 重演', x + 9, metaY + 10, 7, 'rgba(255,216,77,.62)');
    this.hit['lv:' + l.id] = { x, y, w, h };
  }

  drawPlay() {    const W = this.W, H = this.H;
    this.drawHeader(false);

    let y = this.topPad + 46;
    if (this.cfg.announcement) {
      const lines = this.wrap(this.cfg.announcement, W - 54, 11).slice(0, 1);
      const h = lines.length * 15 + 10;
      this.cartoonPanel(14, y, W - 28, h, 10, 'rgba(255,255,255,.12)', 'rgba(255,255,255,.25)');
      lines.forEach((l, i) => this.text(l, 26, y + 5 + i * 15, 11, '#f2e9ff'));
      y += h + 6;
    }

    this.drawLevel(y);
    y += 48;

    this.drawIndicatorBar(y);
    y += 26;

    const chartH = clamp(H - y - 250, 240, 520);
    this.chartRect = { x: 14, y, w: W - 28, h: chartH };
    this.drawChartPro(14, y, W - 28, chartH);
    y += chartH + 7;

    y = this.drawStory(y);
    this.drawStats(y);
    this.drawItemDock(H - 50 - 54);

    this.text('历史形态训练，仅供娱乐，不构成投资建议。', W / 2, H - 13, 8, 'rgba(255,255,255,.38)', 'center');

    if (this.result) this.drawResult();
  }

  // 关卡说明：一段真实行情的来龙去脉 + 一句盘面提示，放在最下面，不再在 K 线下面重复
  drawStory(y) {
    const W = this.W;
    const st = this.state;
    if (!st) return y;
    const story = String(st.story || '');
    const note = String(st.note || '');
    const maxW = W - 48;
    const storyLines = story ? this.wrap(story, maxW, 10).slice(0, 3) : [];
    const noteLines = note ? this.wrap('盘面提示：' + note, maxW, 9).slice(0, 2) : [];
    const h = 24 + storyLines.length * 15 + (noteLines.length ? 8 + noteLines.length * 13 : 0);
    this.cartoonPanel(14, y, W - 28, h, 12, 'rgba(12,21,38,.86)', 'rgba(255,255,255,.18)');
    this.text('关卡说明', 24, y + 4, 9, C.gold, 'left', 'bold');
    let ty = y + 21;
    storyLines.forEach(l => { this.text(l, 24, ty, 10, '#e9e1fb'); ty += 15; });
    if (noteLines.length) {
      ty += 4;
      noteLines.forEach(l => { this.text(l, 24, ty, 9, 'rgba(255,255,255,.52)'); ty += 13; });
    }
    return y + h + 6;
  }

  drawHeader(inSelect) {
    const W = this.W;
    const t = this.topPad;
    const T = this.theme();

    if (inSelect) {
      const iconD = 40;
      this.text('🐮', 12, t + 1, 30, C.white);
      const tx = 12 + iconD + 6;
      this.gameText(CONFIG.GAME_NAME, tx, t + 15, 19, {
        align: 'left', fillTop: T.title.fillTop, fillBottom: T.title.fillBottom,
        stroke: T.title.stroke, strokeColor: T.title.strokeColor,
        family: T.key === 'ink' ? '"STKaiti","KaiTi","Songti SC",serif' : '"PingFang SC","Microsoft YaHei",sans-serif',
        weight: T.key === 'glass' ? 600 : 900,
        shadowColor: 'rgba(0,0,0,.45)', shadowBlur: 4, shadowY: 2
      });
      this.text('选关 · 收益连续累计', tx, t + 28, 9, T.muted);
    } else {
      this.chunkyBtn(12, t, 66, 34, '< 返回', {
        top: T.btn.top, bottom: T.btn.bottom, edge: T.btn.edge, radius: T.btn.r + 4, size: 11,
        color: T.key === 'ink' ? '#7a2a1c' : T.btn.color, strokeColor: T.btn.strokeColor, lw: 1.2
      });
      this.hit.back = { x: 8, y: t - 4, w: 74, h: 42 };
      this.gameText(CONFIG.GAME_NAME, 78, t + 11, 15, {
        align: 'left', fillTop: T.title.fillTop, fillBottom: T.title.fillBottom,
        stroke: T.title.stroke * 0.8, strokeColor: T.title.strokeColor,
        family: T.key === 'ink' ? '"STKaiti","KaiTi","Songti SC",serif' : '"PingFang SC","Microsoft YaHei",sans-serif',
        weight: T.key === 'glass' ? 600 : 900
      });
      const st0 = this.state;
      const live = st0 && st0.portfolio && st0.portfolio.equity != null ? st0.portfolio.equity : null;
      const cash = live != null ? live : Number(this.summary && this.summary.cash != null ? this.summary.cash : 10000);
      const allPct = (cash / 10000 - 1) * 100;
      this.text('总资产 ¥' + fmt(cash) + ' · 累计 ' + (allPct >= 0 ? '+' : '') + fmt(allPct) + '%', 78, t + 21, 8, 'rgba(255,255,255,.55)');
    }

    const hints = this.state ? this.state.hints : 1;
    const bw = 36;
    let bx = W - 10 - bw;
    // 齿轮不要外框，只留图标，垂直居中于标题行
    this.textM('⚙️', bx + bw / 2, t + bw / 2, 21, C.text, 'center', 'normal', 0.5);
    this.hit.settings = { x: bx - 2, y: t, w: bw + 4, h: bw };

    if (!inSelect) {
      bx -= bw + 2;
      this.textM('💡', bx + bw / 2, t + bw / 2, 19, C.text, 'center', 'normal', 0.5);
      this.pill(bx + bw - 17, t, 18, 15, String(hints), { fill: C.gold, size: 9, stroke: C.white, lw: 1 });
      this.hit.hints = { x: bx, y: t, w: bw, h: bw };
    }

    if (this.sidebar && this.sidebar.available) {
      bx -= 62;
      const active = this.sidebar.fromSidebar && !this.sidebar.claimed;
      this.pill(bx, t + 5, 56, 22, this.sidebar.claimed ? '已领取' : (active ? '领奖励' : '入口有奖'), {
        fill: active ? C.gold : 'rgba(255,255,255,.14)',
        color: active ? C.ink : C.text,
        size: 9,
        stroke: 'rgba(255,255,255,.35)'
      });
      this.hit.sidebar = { x: bx, y: t + 5, w: 56, h: 22 };
    }
  }

  drawLevel(y) {
    const W = this.W;
    const lv = this.state && this.state.level ? this.state.level : (this.levels[this.levelIndex] || null);
    const name = lv ? (lv.name || '') : '加载中';
    this.cartoonPanel(14, y, W - 28, 42, 14, 'rgba(18,30,50,.92)', 'rgba(255,255,255,.28)');
    this.pill(22, y + 8, 70, 26, '第 ' + (this.levelIndex + 1) + ' 关', { fill: C.gold, size: 11 });
    this.text(this.ellipsis(name, W - 70 - 100, 15), 100, y + 10, 15, C.text, 'left', 'bold');
    const totalSteps = (this.state && this.state.totalFrames) || 5;
    const curStep = Math.min((this.state && this.state.frame) || 1, totalSteps);
    const text = '本关进度 ' + curStep + '/' + totalSteps;
    const pw2 = 84;
    this.pill(W - 14 - pw2, y + 9, pw2, 24, text, {
      fill: 'rgba(255,255,255,.14)', color: C.text, size: 9, stroke: 'rgba(255,255,255,.28)'
    });
  }

  // ---------- 新版图表：3D K 线 + 指标副图 + 成交量 ----------

  drawChartPro(x, y, w, h) {
    this.cartoonPanel(x, y, w, h, 18, 'rgba(11,20,36,.96)', 'rgba(255,255,255,.34)');
    const st = this.state;
    const cs = st ? st.visible : [];
    const stripW = Math.round(w * 0.25); // 右侧 1/4 留白：只放决策键
    const cw2 = w - stripW;
    if (!cs.length) {
      this.text('行情加载中…', x + cw2 / 2, y + h / 2 - 8, 12, C.muted, 'center');
      return;
    }
    const n = cs.length;
    const histN = st.historyN || 0;
    const active = st.activeIndicator || '';
    const hasPane = ['MACD', 'KDJ', 'RSI'].includes(active);
    const topH = 16;
    const innerTop = y + 4 + topH;
    const innerH = h - (innerTop - y) - 6;
    const paneH = hasPane ? Math.round(innerH * 0.25) : 0;
    const mainH = hasPane ? Math.round(innerH * 0.5) : Math.round((innerH - 4) * 0.75);
    const volH = innerH - mainH - paneH - (hasPane ? 8 : 4);
    const mainTop = innerTop;
    const mainBot = mainTop + mainH;
    this.chartMainBottom = mainBot;
    const paneTop = mainBot + 4;
    const volTop = hasPane ? paneTop + paneH + 4 : mainBot + 4;
    const volBot = volTop + volH;
    const padL = 34, padR = 4;
    const chartX = x + 2;
    const pw = cw2 - padL - padR - 2;
    // 优先用服务端按整段真实行情算好的指标值（candle.ind），保证每一根都是“那一段的真实值”；
    // 老服务端没有 ind 时，退回用预热 K 线 + 已展示 K 线现算。
    const warm = (this.state.warmup || []);
    let all;
    if (cs.every(c => c && c.ind && c.ind.macd && c.ind.boll)) {
      const pick = k => cs.map(c => c.ind[k]);
      all = {
        ma5: pick('ma5'), ma10: pick('ma10'), ma20: pick('ma20'),
        ema12: pick('ema12'), ema26: pick('ema26'),
        macd: { dif: cs.map(c => c.ind.macd.dif), dea: cs.map(c => c.ind.macd.dea), hist: cs.map(c => c.ind.macd.hist) },
        kdj: { k: cs.map(c => c.ind.kdj.k), d: cs.map(c => c.ind.kdj.d), j: cs.map(c => c.ind.kdj.j) },
        rsi14: pick('rsi14'),
        boll: { mid: cs.map(c => c.ind.boll.mid), up: cs.map(c => c.ind.boll.up), low: cs.map(c => c.ind.boll.low) },
        volMa5: pick('volMa5'), volMa10: pick('volMa10')
      };
    } else {
      const allFull = IND.computeAll(warm.concat(cs));
      const off = warm.length;
      const tail = arr => arr.slice(off);
      all = {
        ma5: tail(allFull.ma5), ma10: tail(allFull.ma10), ma20: tail(allFull.ma20),
        ema12: tail(allFull.ema12), ema26: tail(allFull.ema26),
        macd: { dif: tail(allFull.macd.dif), dea: tail(allFull.macd.dea), hist: tail(allFull.macd.hist) },
        kdj: { k: tail(allFull.kdj.k), d: tail(allFull.kdj.d), j: tail(allFull.kdj.j) },
        rsi14: tail(allFull.rsi14),
        boll: { mid: tail(allFull.boll.mid), up: tail(allFull.boll.up), low: tail(allFull.boll.low) },
        volMa5: tail(allFull.volMa5), volMa10: tail(allFull.volMa10)
      };
    }

    this.fillRound(x + 8, y + 3, cw2 - 14, topH - 1, 6, 'rgba(255,255,255,.09)');
    this.text('日线', x + 14, y + 4, 9, 'rgba(255,255,255,.72)', 'left', 'bold');
    const lastVal = arr => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return arr[i]; return null; };
    let legend = [
      ['MA5', all.ma5, '#ffd84d'],
      ['MA10', all.ma10, '#7ad7ff'],
      ['MA20', all.ma20, '#ff8ac7']
    ];
    if (active === 'BOLL') {
      legend = [['UP', all.boll.up, '#ffd84d'], ['MID', all.boll.mid, '#7ad7ff'], ['LOW', all.boll.low, '#ffd84d']];
    } else if (active === 'EXPMA') {
      legend = [['EMA12', all.ema12, '#ffa050'], ['EMA26', all.ema26, '#78dcdc']];
    }
    // 指标数值：解锁后在图例上直接给当前值，不再只有一条线
    let lx2 = x + 40;
    legend.forEach(([label, arr, color]) => {
      const v = lastVal(arr);
      ctx.font = '7px -apple-system,BlinkMacSystemFont,sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = color;
      const txt = label + (v == null ? '' : ' ' + Number(v).toFixed(2));
      ctx.fillText(txt, lx2, y + 5);
      lx2 += ctx.measureText(txt).width + 7;
    });
    // 成交量数值也放在上面，和价格同屏看
    const lastC = cs[n - 1];
    const volTxt = '量 ' + ((lastC && lastC.volume) ? (lastC.volume >= 10000 ? (lastC.volume / 10000).toFixed(2) + '万' : String(Math.round(lastC.volume))) : '—');
    this.text(volTxt, x + cw2 - 10, y + 5, 7.5, 'rgba(180,200,225,.72)', 'right');
    this.fillRound(chartX + padL - 2, mainTop - 2, pw + 4, mainH + 4, 10, 'rgba(7,14,26,.60)');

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
    const px = i => chartX + padL + (n <= 1 ? pw / 2 : i / (n - 1) * pw);
    const cw = Math.max(3, Math.min(12, pw / Math.max(1, n) * 0.7));
    this.geo = { x: chartX, padL, pw, n, mainTop, mainH, hi, lo, volTop, volBot, volH };
    this.drawDecisionStrip(x + cw2, y, stripW, h);

    // 主图横向网格与价格
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      const yy = py(v);
      ctx.strokeStyle = 'rgba(255,255,255,.055)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(chartX + padL, yy); ctx.lineTo(chartX + padL + pw, yy); ctx.stroke();
      ctx.fillStyle = 'rgba(150,168,198,.55)';
      ctx.fillText(v.toFixed(1), chartX + padL - 4, yy);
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

    // MA 默认免费；BOLL / EXPMA 只看一个，避免线条压在一起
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
    if (active !== 'BOLL' && active !== 'EXPMA') {
      series(all.ma5, 'rgba(247,201,72,.9)');
      series(all.ma10, 'rgba(110,168,255,.82)');
      series(all.ma20, 'rgba(190,120,255,.75)');
    }
    if (active === 'EXPMA') {
      series(all.ema12, 'rgba(255,160,80,.95)');
      series(all.ema26, 'rgba(120,220,220,.9)');
    }
    if (active === 'BOLL') {
      series(all.boll.up, 'rgba(247,201,72,.7)');
      series(all.boll.mid, 'rgba(110,168,255,.8)');
      series(all.boll.low, 'rgba(247,201,72,.7)');
    }

    // 指标副图
    if (hasPane) {
      ctx.fillStyle = 'rgba(9,15,27,.72)';
      ctx.fillRect(chartX + padL - 2, paneTop, pw + 4, paneH);
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.beginPath(); ctx.moveTo(chartX + padL, paneTop); ctx.lineTo(chartX + padL + pw, paneTop); ctx.stroke();
    }
    if (active === 'MACD') this.drawMacdPane(chartX + padL, paneTop + 1, pw, paneH - 2, all, px, cw);
    if (active === 'KDJ') this.drawKdjPane(chartX + padL, paneTop + 1, pw, paneH - 2, all, px);
    if (active === 'RSI') this.drawRsiPane(chartX + padL, paneTop + 1, pw, paneH - 2, all, px);

    // 成交量
    ctx.fillStyle = 'rgba(9,15,27,.65)';
    ctx.fillRect(chartX + padL - 2, volTop, pw + 4, volH - 6);
    this.text('VOL', chartX + padL + 1, volTop + 1, 8, 'rgba(160,178,210,.8)');
    const volBase = volBot - 12;
    const volMax = Math.max(vmax, ...all.volMa10.filter(v => v != null), 1);
    const volY = v => volBase - (v / volMax) * (volH - 20);
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      const cx = px(i);
      const vh = Math.max(1, (c.volume || 0) / volMax * (volH - 20));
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

    if (this.cross != null && this.cross >= 0 && this.cross < n) this.drawCrosshair(cs, px, py, hi, lo);

    ctx.fillStyle = 'rgba(150,168,198,.6)';
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
  }

  // 决策键：放在右侧 1/4 留白里，只留“买 / 卖 ▶”和“跳过”，两个一样大
  // 决策键：K 线右下角横向摆两个一样大的小按钮——「买/卖」+「→」（跳过），不显示剩余跳数
  drawDecisionStrip(sx, sy, sw, sh) {
    const st = this.state;
    if (!st) return;
    const g = this.geo;
    const p = st.portfolio || { shares: 0 };
    const holding = Number(p.shares || 0) > 0;
    const disabled = this.busy || !!this.result;
    const bw = 30, bh = 20, gap = 6;
    const total = bw * 2 + gap;
    const x0 = sx + Math.max(4, (sw - total) / 2);
    const by = (g ? g.mainTop + g.mainH : sy + sh - 30) - bh - 8;

    const col = holding ? C.green : C.red;
    this.fillRound(x0 + 1, by + 2, bw, bh, 8, 'rgba(10,4,28,.45)');
    this.fillRound(x0, by, bw, bh, 8, disabled ? 'rgba(255,255,255,.13)' : col);
    this.strokeRound(x0, by, bw, bh, 8, disabled ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.8)', 1.5);
    this.text(holding ? '卖' : '买', x0 + bw / 2, by + 5, 11, disabled ? 'rgba(255,255,255,.45)' : C.white, 'center', 'bold');
    if (!disabled) this.hit[holding ? 'sell' : 'buy'] = { x: x0 - 8, y: by - 8, w: bw + 16, h: bh + 16 };

    const ax = x0 + bw + gap;
    this.fillRound(ax + 1, by + 2, bw, bh, 8, 'rgba(10,4,28,.45)');
    this.fillRound(ax, by, bw, bh, 8, disabled ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.14)');
    this.strokeRound(ax, by, bw, bh, 8, 'rgba(255,255,255,.34)', 1.5);
    this.text('→', ax + bw / 2, by + 4, 13, disabled ? 'rgba(255,255,255,.3)' : C.text, 'center', 'bold');
    if (!disabled) this.hit.skip = { x: ax - 8, y: by - 8, w: bw + 16, h: bh + 16 };
  }

  // 十字星：点/拖 K 线区，显示这一根的价格与日期
  drawCrosshair(cs, px, py, hi, lo) {
    const i = this.cross;
    const c = cs[i];
    if (!c) return;
    const g = this.geo;
    const x = px(i);
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash && ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(x, g.mainTop); ctx.lineTo(x, g.volBot); ctx.stroke();
    const cy = py(c.close);
    ctx.beginPath(); ctx.moveTo(g.x + g.padL, cy); ctx.lineTo(g.x + g.padL + g.pw, cy); ctx.stroke();
    ctx.setLineDash && ctx.setLineDash([]);

    // 右侧价格标签
    this.fillRound(g.x + g.padL + g.pw - 40, cy - 8, 42, 15, 4, 'rgba(255,216,77,.92)');
    this.text(c.close.toFixed(2), g.x + g.padL + g.pw - 19, cy - 7, 8, C.ink, 'center', 'bold');

    // 顶部信息块
    const up = c.close >= c.open;
    const pct = ((c.close - c.open) / (c.open || 1) * 100);
    const txt = c.date + '  开' + c.open.toFixed(2) + ' 高' + c.high.toFixed(2) + ' 低' + c.low.toFixed(2) + ' 收' + c.close.toFixed(2);
    const boxW = Math.min(g.pw, 236);
    const bx = clamp(x - boxW / 2, g.x + g.padL, g.x + g.padL + g.pw - boxW);
    this.fillRound(bx, g.mainTop + 3, boxW, 30, 6, 'rgba(9,4,26,.9)');
    this.strokeRound(bx, g.mainTop + 3, boxW, 30, 6, 'rgba(255,255,255,.22)', 1);
    this.text(c.date, bx + 6, g.mainTop + 5, 8, 'rgba(255,255,255,.6)');
    this.text('开' + c.open.toFixed(2) + ' 高' + c.high.toFixed(2) + ' 低' + c.low.toFixed(2) + ' 收' + c.close.toFixed(2), bx + 6, g.mainTop + 16, 8, 'rgba(255,255,255,.88)');
    this.text((up ? '+' : '') + pct.toFixed(2) + '%', bx + boxW - 8, g.mainTop + 16, 9, up ? '#ff8b96' : '#5fe3bf', 'right', 'bold');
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
    const names = st.optional || [];
    if (!names.length) return;
    const gap = 5;
    const cw = (W - 28 - gap * (names.length - 1)) / Math.max(1, names.length);
    let x = 14;
    const h = 21;
    names.forEach(name => {
      const active = st.activeIndicator === name;
      const unlocked = st.unlocked.includes(name);
      const freeLeft = Number(st.hints || 0) > 0;
      this.fillRound(x, y, cw, h, 9, active ? 'rgba(255,216,77,.94)' : (unlocked ? 'rgba(255,255,255,.16)' : 'rgba(7,13,24,.55)'));
      this.strokeRound(x, y, cw, h, 9, active ? C.white : (unlocked ? 'rgba(255,255,255,.30)' : 'rgba(255,255,255,.13)'), 1.4);
      this.text(name, x + cw / 2, y + 5, 10, active ? C.ink : (unlocked ? C.text : C.dim), 'center', 'bold');
      this.hit['ind:' + name] = { x, y, w: cw, h };
      x += cw + gap;
    });
  }

  drawStats(y) {
    const W = this.W;
    const gap = 7;
    const sw = (W - 28 - gap * 2) / 3;
    const p = (this.state && this.state.portfolio) || { equity: 10000, returnPct: 0, shares: 0 };
    const items = [
      { k: '总资产', v: fmt(p.equity), c: C.text },
      { k: '本关收益', v: (p.returnPct >= 0 ? '+' : '') + fmt(p.returnPct) + '%', c: p.returnPct >= 0 ? C.red : C.green },
      { k: '持仓', v: p.shares > 0 ? '持股' : '空仓', c: p.shares > 0 ? C.gold : C.muted }
    ];
    items.forEach((it, i) => {
      const x = 14 + i * (sw + gap);
      this.fillRound(x, y, sw, 40, 12, 'rgba(255,255,255,.12)');
      this.strokeRound(x, y, sw, 40, 12, 'rgba(255,255,255,.24)', 1.4);
      this.text(it.k, x + 9, y + 6, 9, C.muted);
      this.text(it.v, x + 9, y + 19, 14, it.c, 'left', 'bold');
    });
  }

  drawIdleTip() {
    const r = this.chartRect;
    if (!r) return;
    const w = Math.min(this.W - 44, 252);
    const h = 38;
    const x = (this.W - w) / 2;
    const y = r.y + 26;
    ctx.fillStyle = 'rgba(255,216,77,.96)';
    ctx.beginPath();
    ctx.moveTo(x + w - 40, y + 1);
    ctx.lineTo(x + w - 30, y - 9);
    ctx.lineTo(x + w - 22, y + 1);
    ctx.closePath();
    ctx.fill();
    this.fillRound(x, y, w, h, 14, 'rgba(255,216,77,.96)');
    this.strokeRound(x, y, w, h, 14, C.white, 2);
    this.text('👆', x + 9, y + 9, 15, C.ink);
    this.text('不好判断涨跌？', x + 32, y + 6, 11, C.ink, 'left', 'bold');
    this.text('点上面的指标来辅助判断', x + 32, y + 21, 9, 'rgba(32,18,63,.72)');
  }

  drawDialog() {
    const W = this.W, H = this.H, d = this.dialog;
    ctx.fillStyle = 'rgba(3,7,12,.80)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 40, 318);
    const lines = this.wrap(d.text || '', cw - 40, 12).slice(0, 6);
    const opts = d.kind === 'pick' ? (d.options || []) : [];
    const optH = 40;
    const ch = 100 + lines.length * 18 + opts.length * optH;
    const x = (W - cw) / 2, y = Math.max(40, (H - ch) / 2);
    this.cartoonPanel(x, y, cw, ch, 22, 'rgba(16,27,46,.98)', 'rgba(255,255,255,.46)');
    this.gameText(d.title || '', W / 2, y + 27, 16, { fillTop: '#ffffff', fillBottom: '#ffe9a8', stroke: 3.4, strokeColor: 'rgba(8,20,36,.9)' });
    lines.forEach((l, i) => this.text(l, x + 20, y + 46 + i * 18, 12, '#e8dffb'));
    opts.forEach((name, i) => {
      const oy = y + 52 + lines.length * 18 + i * optH;
      this.fillRound(x + 18, oy, cw - 36, 32, 10, 'rgba(255,255,255,.14)');
      this.strokeRound(x + 18, oy, cw - 36, 32, 10, 'rgba(255,216,77,.5)', 1.4);
      this.text(name, x + 30, oy + 8, 13, C.gold, 'left', 'bold');
      const unlocked = this.state && this.state.unlocked && this.state.unlocked.includes(name);
      this.text(unlocked ? '已解锁' : '点击解锁', x + cw - 30, oy + 10, 10, 'rgba(255,255,255,.6)', 'right');
      this.hit['pick:' + name] = { x: x + 18, y: oy, w: cw - 36, h: 32 };
    });
    const by = y + ch - 56;
    const two = d.kind !== 'pick' && d.kind !== 'info' && d.cancel !== false;
    const bw = two ? (cw - 52) / 2 : cw - 40;
    if (two) {
      this.chunkyBtn(x + 20, by, bw, 40, '取消', {
        top: 'rgba(70,100,138,.98)', bottom: 'rgba(36,58,86,.98)', edge: 5, radius: 14, size: 13,
        color: C.white, strokeColor: 'rgba(255,255,255,.34)', lw: 1.4
      });
      this.hit.dlgCancel = { x: x + 20, y: by, w: bw, h: 40 };
    }
    const okX = two ? x + 32 + bw : x + 20;
    const okLabel = String(d.ok || '确定');
    const okSize = (okLabel.length > 9 ? 10 : (okLabel.length > 7 ? 11 : 13));
    this.chunkyBtn(okX, by, bw, 40, okLabel, {
      top: '#ffe488', bottom: '#efa11f', edge: 5, radius: 14, size: okSize, color: '#2a1a02'
    });
    this.hit.dlgOk = { x: okX, y: by, w: bw, h: 40 };
  }

  drawItemDock(y) {
    const W = this.W;
    const st = this.state;
    if (!st) return;
    const items = [
      { key: 'hint', icon: '💡', label: '提示', color: 'rgba(255,216,77,.88)' },
      { key: 'undo', icon: '↩️', label: '反悔', color: 'rgba(122,215,255,.82)' },
      { key: 'replay', icon: '🔄', label: '重演', color: 'rgba(255,138,199,.86)' }
    ];
    const slot = (W - 28) / 3;
    const d = 54;
    items.forEach((it, i) => {
      const x = 14 + i * slot + (slot - d) / 2;
      const n = st.items ? (st.items[it.key] || 0) : 0;
      this.iconBubble(x, y, d, it.icon, {
        fill: n > 0 ? it.color : 'rgba(255,255,255,.10)',
        stroke: n > 0 ? 'rgba(255,255,255,.70)' : 'rgba(255,255,255,.22)',
        iconSize: 22
      });
      this.textM(it.label, x + d / 2, y + d - 11, 8, n > 0 ? C.text : C.dim, 'center', 'bold');
      this.pill(x + d - 19, y - 4, 20, 17, String(n), {
        fill: n > 0 ? C.gold : 'rgba(255,255,255,.18)',
        color: n > 0 ? C.ink : C.muted,
        size: 9,
        stroke: C.white,
        lw: 1
      });
      if (!this.busy && !this.result) this.hit['item:' + it.key] = { x, y, w: d, h: d };
    });
  }

  button(x, y, w, h, label, bg, disabled, id) {
    const edge = 5;
    const g = ctx.createLinearGradient(x, y, x, y + h - edge);
    g.addColorStop(0, bg);
    g.addColorStop(1, 'rgba(0,0,0,.42)');
    this.fillRound(x, y + edge, w, h - edge, 13, 'rgba(3,8,16,.5)');
    this.fillRound(x, y, w, h - edge, 13, g);
    this.strokeRound(x, y, w, h - edge, 13, disabled ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.7)', 1.6);
    if (!disabled) this.hit[id] = { x, y, w, h };
    const size = 15;
    this.textM(this.fitLabel(label, w, size), x + w / 2, y + (h - edge) / 2, size, disabled ? 'rgba(255,255,255,.42)' : C.white, 'center', 'bold');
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

  drawLogLine(y) {
    const W = this.W;
    const line = this.wrap(this.log || '', W - 76, 9)[0] || '';
    if (!line) return;
    this.fillRound(14, y, W - 28, 26, 12, 'rgba(255,255,255,.10)');
    this.strokeRound(14, y, W - 28, 26, 12, 'rgba(255,255,255,.18)', 1);
    this.text('🐮', 21, y + 6, 11, C.white);
    this.text(line, 42, y + 7, 9, '#efe8ff');
  }

  drawLog(y) {
    const W = this.W;
    this.fillRound(14, y, W - 28, 42, 16, 'rgba(255,255,255,.12)');
    this.strokeRound(14, y, W - 28, 42, 16, 'rgba(255,255,255,.26)', 1.5);
    this.fillRound(24, y + 9, 26, 26, 13, 'rgba(255,216,77,.22)');
    this.text('🐮', 28, y + 12, 15, C.white);
    const lines = this.wrap(this.log, W - 84, 10).slice(0, 2);
    lines.forEach((l, i) => this.text(l, 58, y + 7 + i * 15, 10, '#f2e9ff'));
  }

  drawLoading() {
    const W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(8,12,24,.78)';
    ctx.fillRect(0, 0, W, H);
    this.text(this.loadingText, W / 2, H / 2 - 18, 13, C.text, 'center');
    this.fillRound(W / 2 - 30, H / 2 + 8, 60, 5, 3, 'rgba(255,255,255,.16)');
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
    ctx.fillStyle = 'rgba(3,7,12,.82)';
    ctx.fillRect(0, 0, W, H);
    if (r.returnPct > 0) {
      const cols = ['#ffd84d', '#ff8ac7', '#7ad7ff', '#37dda2', '#ff5c7a'];
      for (let i = 0; i < 26; i++) {
        const cx2 = (i * 97 + 30) % W;
        const cy2 = ((i * 53 + 20) % Math.max(1, H - 140)) + 8;
        ctx.save();
        ctx.translate(cx2, cy2);
        ctx.rotate((i % 7) * 0.4);
        ctx.fillStyle = cols[i % cols.length];
        ctx.globalAlpha = 0.7;
        ctx.fillRect(-3, -2, 6, 4);
        ctx.restore();
      }
    }
    const cw = Math.min(W - 32, 344);
    const ch = 404;
    const x = (W - cw) / 2, y = Math.max(18, (H - ch) / 2);
    this.cartoonPanel(x, y, cw, ch, 22, 'rgba(16,27,46,.97)', 'rgba(255,255,255,.48)');

    const up = r.returnPct >= 0;
    this.text(r.earlyExit ? '中途退出 · 已结算' : (up ? '🎉 闯关完成' : '这关亏了'), W / 2, y + 14, 20, C.text, 'center', 'bold');
    this.text('第 ' + (this.levelIndex + 1) + ' 关 · ' + this.ellipsis(r.levelName || '', cw - 40, 10), W / 2, y + 42, 10, C.muted, 'center');

    const stars = '★'.repeat(Math.max(0, r.stars)) + '☆'.repeat(Math.max(0, 5 - r.stars));
    this.text(stars, W / 2, y + 64, 26, C.gold, 'center');
    this.text(r.maxReturnPct > 0 ? '理论最大 +' + fmt(r.maxReturnPct) + '%' : '这一段没有可盈利的买入点', W / 2, y + 92, 9, 'rgba(255,255,255,.5)', 'center');

    // 大数字与下面标签拉开行距，避免叠字
    this.text((up ? '+' : '') + fmt(r.returnPct) + '%', W / 2, y + 114, 26, up ? C.red : C.green, 'center', 'bold');
    this.text('本关收益率', W / 2, y + 150, 9, C.muted, 'center');

    const gap = 8;
    const sw = (cw - 36 - gap * 2) / 3;
    const chips = [
      { k: '本关盈亏', v: (r.pnl >= 0 ? '+' : '') + fmt(r.pnl), c: r.pnl >= 0 ? C.red : C.green },
      { k: '总资产', v: fmt(r.equity), c: C.gold },
      { k: '累计收益', v: (r.totalPct >= 0 ? '+' : '') + fmt(r.totalPct) + '%', c: r.totalPct >= 0 ? C.red : C.green }
    ];
    chips.forEach((it, i) => {
      const bx = x + 18 + i * (sw + gap);
      this.fillRound(bx, y + 168, sw, 50, 12, 'rgba(255,255,255,.09)');
      this.strokeRound(bx, y + 168, sw, 50, 12, 'rgba(255,255,255,.20)', 1.2);
      this.text(it.k, bx + sw / 2, y + 175, 9, C.muted, 'center');
      this.text(it.v, bx + sw / 2, y + 190, 13, it.c, 'center', 'bold');
    });

    const note = r.earlyExit
      ? '中途退出，按当前价结算，剩余跳数不计入。'
      : (r.forcedClose ? '结束时仍持股，按最后一根收盘价结算。' : '已按你最后一次卖出结算。');
    this.text(note + '收益会累加进总资产。', W / 2, y + 226, 9, 'rgba(255,255,255,.5)', 'center');

    // 游戏化立体按钮：厚底边 + 渐变面 + 顶部高光，文字严格居中
    const halfW = (cw - 44) / 2;
    const by1 = y + 250;

    this.chunkyBtn(x + 16, by1, halfW, 48, '再玩本关', {
      top: '#4a7fb5', bottom: '#2d5480', edge: 6, radius: 16, size: 16, color: C.white, strokeColor: 'rgba(255,255,255,.55)'
    });
    this.hit.again = { x: x + 16, y: by1, w: halfW, h: 48 };

    const nx = x + 28 + halfW;
    this.chunkyBtn(nx, by1, halfW, 48, this.levelIndex + 1 < this.levels.length ? '下一关 ▶' : '全部通关 ▶', {
      top: '#ffe488', bottom: '#efa11f', edge: 6, radius: 16, size: 17, color: '#2a1a02'
    });
    this.hit.next = { x: nx, y: by1, w: halfW, h: 48 };

    const by2 = y + 306;
    const sx1 = x + 16, sx2 = x + 28 + halfW;
    this.chunkyBtn(sx1, by2, halfW, 42, '分享战绩图', {
      top: '#ffb3d2', bottom: '#ee5f97', edge: 5, radius: 15, size: 14, color: '#3d0b22', strokeColor: 'rgba(255,255,255,.72)'
    });
    this.hit.sharePic = { x: sx1, y: by2, w: halfW, h: 42 };

    this.chunkyBtn(sx2, by2, halfW, 42, this.videoPath ? '分享录屏' : (this.recording ? '录制中…' : '分享录屏'), {
      top: '#9fe4ff', bottom: '#3fa3da', edge: 5, radius: 15, size: 14, color: '#062a3a', strokeColor: 'rgba(255,255,255,.72)'
    });
    this.hit.shareVideo = { x: sx2, y: by2, w: halfW, h: 42 };

    this.chunkyBtn(x + cw / 2 - 54, y + 358, 108, 32, '返回选关', {
      top: 'rgba(60,88,124,.95)', bottom: 'rgba(30,50,76,.95)', edge: 4, radius: 14, size: 11,
      color: 'rgba(255,255,255,.85)', strokeColor: 'rgba(255,255,255,.26)', lw: 1.2
    });
    this.hit.toSelect = { x: x + cw / 2 - 54, y: y + 358, w: 108, h: 32 };

    if (this.shareMsg) {
      this.text(this.shareMsg, W / 2, y + 386, 8, this.shareMsg.indexOf('失败') >= 0 ? '#ffb3c0' : C.mint, 'center');
    }
  }

  drawError() {
    const W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(8,12,24,.86)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 40, 330);
    const ch = 210;
    const x = (W - cw) / 2, y = (H - ch) / 2;
    this.fillRound(x, y, cw, ch, 16, 'rgba(16,27,46,.98)');
    this.strokeRound(x, y, cw, ch, 16, 'rgba(255,255,255,.42)', 2);
    this.text('进入失败', W / 2, y + 18, 18, C.text, 'center', 'bold');
    this.wrap(this.error, cw - 36, 11).slice(0, 4).forEach((l, i) =>
      this.text(l, x + 18, y + 52 + i * 16, 11, '#ffb3ba'));
    this.chunkyBtn(x + 18, y + 135, cw - 36, 42, '重新进入', {
      top: '#ffe488', bottom: '#efa11f', edge: 5, radius: 14, size: 14, color: '#2a1a02'
    });
    this.hit.retry = { x: x + 18, y: y + 135, w: cw - 36, h: 42 };
    this.textM('检查服务地址 / 网络 / 登录配置', W / 2, y + 186, 9, C.dim);
  }

  drawErrorToastOnly() {
    this.text(this.error, 15, this.H - 65, 10, '#ffb3ba');
  }

  // ---------- input ----------

  onTap(x, y) {
    this.startAudioOnce();
    this.drag = y;
    if (this.idleTip) {
      this.idleTip = false;
      this.draw();
    }
    this.resetIdle();
    // 设置浮层优先吃掉点击
    if (this.settings) {
      if (this.inside(this.hit.setClose, x, y)) { this.settings = false; this.draw(); return; }
      if (this.inside(this.hit['set:bgm'], x, y)) return this.toggleBgm();
      if (this.inside(this.hit['set:sfx'], x, y)) return this.toggleSfx();
      return;
    }
    // 排行榜页面
    if (this.scene === 'rank') {
      if (this.inside(this.hit.rankBack, x, y)) {
        this.board = null;
        this.scene = 'select';
        this.draw();
        return;
      }
      for (let i = 0; i < 5; i++) {
        if (this.inside(this.hit['rTab:' + i], x, y)) {
          this.board.tab = i;
          this.rankScroll = 0;
          this.draw();
          return;
        }
      }
      this.drag = { y, scroll: this.rankScroll || 0 };
      return;
    }
    // 开始页
    if (this.scene === 'start') {
      if (this.inside(this.hit.startGame, x, y)) {
        this.scene = 'select';
        this.startAudioOnce();
        this.draw();
      }
      return;
    }
    if (this.dialog) {
      if (this.inside(this.hit.dlgCancel, x, y)) return this.closeDialog();
      for (const key of Object.keys(this.hit || {})) {
        if (key.indexOf('pick:') === 0 && this.inside(this.hit[key], x, y)) {
          const name = key.slice(5);
          this.dialog = null;
          return this.clickIndicator(name);
        }
      }
      if (this.inside(this.hit.dlgOk, x, y)) {
        const d = this.dialog;
        this.dialog = null;
        if (d.kind === 'unlock') return this.unlockIndicator(d.name);
        if (d.kind === 'unlockAll') return this.startUnlockAds();
        if (d.kind === 'replayLevel') {
          const lid = d.levelId;
          this.levelIndex = Math.max(0, this.levels.findIndex(l => l.id === lid));
          return this.replayThenStart(lid);
        }
        if (d.kind === 'allDone') return this.openSelect();
        if (d.kind === 'ad') {
          const after = d.after === 'replay' ? () => this.replayLevel() : (d.after === 'start' && d.levelId ? () => this.replayThenStart(d.levelId) : null);
          return this.watchAd(d.item, d.name ? () => this.unlockIndicator(d.name) : after);
        }
        return this.draw();
      }
      return;
    }
    if (this.inside(this.hit.back, x, y)) return this.exitLevel();
    if (this.inside(this.hit.settings, x, y)) {
      this.settings = true;
      this.draw();
      return;
    }
    if (this.inside(this.hit.hints, x, y)) return this.useHintItem();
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
      if (this.inside(this.hit.toSelect, x, y)) {
        this.openSelect();
      } else if (this.inside(this.hit.again, x, y)) {
        this.replayLevel();
      } else if (this.inside(this.hit.next, x, y)) {
        // 最后一关通关后不再循环回第 1 关，提示全部通关
        if (this.levelIndex + 1 >= this.levels.length) {
          this.dialog = {
            title: '全部通关 🎉',
            text: '五关都打完了，累计资产已经结算。回列表挑一关，再找找历史的感觉。',
            ok: '返回列表',
            cancel: false,
            kind: 'allDone'
          };
          this.draw();
          return;
        }
        this.chooseLevel(this.levels[this.levelIndex + 1].id);
      } else if (this.inside(this.hit.sharePic, x, y)) {
        this.shareResult('picture');
      } else if (this.inside(this.hit.shareVideo, x, y)) {
        if (this.recording) {
          this.stopRecording();
          this.shareMsg = '正在完成录屏，请稍后再点一次';
          this.draw();
          return;
        }
        this.shareResult('video');
      }
      return;
    }

    // 选关页：点关卡进入（已通关→耗重演；未解锁→看广告解锁）
    if (this.scene === 'select') {
      if (this.inside(this.hit.pagePrev, x, y)) {
        this.selectPage = Math.max(0, (this.selectPage || 0) - 1);
        this.draw();
        return;
      }
      if (this.inside(this.hit.pageNext, x, y)) {
        this.selectPage = (this.selectPage || 0) + 1;
        this.draw();
        return;
      }
      if (this.inside(this.hit.jumpCurrent, x, y)) {
        const cur = this.currentLevelIndex();
        this.selectPage = Math.floor(cur / 10);
        this.showToast('已定位到第 ' + (cur + 1) + ' 关');
        return;
      }
      if (this.inside(this.hit.follow, x, y)) return this.followDouyin();
      // 添加到桌面必须在 onTouchEnd 里同步调，这里不处理
      for (const key of Object.keys(this.hit || {})) {
        if (key.indexOf('lv:') === 0 && this.inside(this.hit[key], x, y)) {
          return this.chooseLevel(key.slice(3));
        }
      }
      if (this.inside(this.hit.board, x, y)) return this.openRank(0);
      if (this.inside(this.hit.modeFuture, x, y)) {
        this.showToast('分时模式（困难）正在做，先把 K 线练熟');
        return;
      }
      return;
    }
    if (this.busy || !this.state) return;

    // 点 K 线区域：十字星定位
    const g = this.geo;
    if (g && y >= g.mainTop - 6 && y <= g.volBot + 6 && x <= g.x + g.padL + g.pw + 8) {
      this.cross = clamp(Math.round((x - (g.x + g.padL)) / (g.pw || 1) * (g.n - 1)), 0, g.n - 1);
      this.draw();
      return;
    }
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
        return this.clickIndicator(key.slice(4));
      }
    }
    if (this.inside(this.hit.buy, x, y)) return this.act('buy');
    if (this.inside(this.hit.sell, x, y)) return this.act('sell');
    if (this.inside(this.hit.skip, x, y)) return this.act('skip');
  }

  inside(r, x, y) {
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  // 手指拖动：K 线区十字星跟随（选关页已改为翻页，不再拖动滚动）
  onMove(x, y) {
    if (this.dialog || this.sidebar && this.sidebar.show || this.settings) return;
    if (this.scene === 'rank') {
      if (this.drag && typeof this.drag === 'object' && this.drag.scroll != null) {
        const rows = this.boardRows((this.board && this.board.tab) || 0).length;
        const listTop = this.topPad + 80;
        const viewH = (this.H - 58) - listTop;
        const maxScroll = Math.max(0, rows * 46 - viewH);
        this.rankScroll = clamp(this.drag.scroll + (this.drag.y - y), 0, maxScroll);
        this.draw();
      }
      return;
    }
    if (this.scene !== 'play') return;
    const g = this.geo;
    if (!g || !this.state || this.result) return;
    if (y < g.mainTop - 8 || y > g.volBot + 8) return;
    if (x < g.x + g.padL - 12 || x > g.x + g.padL + g.pw + 12) return;
    const idx = clamp(Math.round((x - (g.x + g.padL)) / (g.pw || 1) * (g.n - 1)), 0, g.n - 1);
    if (idx !== this.cross) {
      this.cross = idx;
      this.resetIdle();
      this.draw();
    }
  }

  onEnd(x, y) {
    this.drag = null;
    // tt.addShortcut 要求由用户点击同步触发，只能放在 onTouchEnd 里
    if (x != null && y != null && this.scene === 'select' && !this.dialog && !this.settings &&
      this.inside(this.hit.shortcut, x, y)) {
      this.addShortcutNow();
    }
  }
}

game = new Game();
if (typeof GameGlobal !== 'undefined') GameGlobal.__game = game;
if (typeof window !== 'undefined') window.__game = game;
