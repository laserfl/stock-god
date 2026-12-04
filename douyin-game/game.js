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
  bg0: '#241150', bg1: '#4a2a8c', card: 'rgba(52,34,108,.94)', card2: '#2a1b5c',
  line: 'rgba(255,255,255,.22)', text: '#fff8f0', muted: '#cfc2ef', dim: '#9b8cc7',
  red: '#ff5c7a', green: '#37dda2', gold: '#ffd84d', blue: '#7ad7ff',
  white: '#ffffff', pink: '#ff8ac7', purple: '#8b5cf6', orange: '#ff9a4d',
  ink: '#20123f', mint: '#bfffe6'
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

    this.bgmOn = getStorage('nz_bgm_on', '1') !== '0';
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
    if (!this.bgmOn || typeof tt.createInnerAudioContext !== 'function') return;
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
      this.recorder.start({ duration: 30 });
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
    if (r) return '我在《牛熊闯关》第' + n + '关拿到' + r.stars + '星，收益' + (r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%，你能超过我吗？';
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
      const r = this.result || { stars: 0, returnPct: 0 };
      g.fillStyle = 'rgba(32,18,63,.72)';
      g.fillRect(70, 210, w - 140, 300);
      g.strokeStyle = '#ffd84d'; g.lineWidth = 4;
      g.strokeRect(70, 210, w - 140, 300);
      g.fillStyle = '#fff8f0';
      g.font = 'bold 34px sans-serif';
      g.fillText('第 ' + (this.levelIndex + 1) + ' 关', w / 2, 270);
      g.font = 'bold 72px sans-serif';
      g.fillStyle = '#ffd84d';
      g.fillText('★'.repeat(Math.max(0, r.stars)), w / 2, 360);
      g.font = 'bold 54px sans-serif';
      g.fillStyle = r.returnPct >= 0 ? '#ff8aa4' : '#5ff0bc';
      g.fillText((r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%', w / 2, 452);
      g.font = '22px sans-serif';
      g.fillStyle = '#cfc2ef';
      g.fillText('这局你跑赢了几根 K 线？', w / 2, 492);
      g.fillStyle = '#ffd84d';
      g.beginPath();
      const bx = 150, by = 590, bw = 300, bh = 84, br = 42;
      g.moveTo(bx + br, by);
      g.arcTo(bx + bw, by, bx + bw, by + bh, br);
      g.arcTo(bx + bw, by + bh, bx, by + bh, br);
      g.arcTo(bx, by + bh, bx, by, br);
      g.arcTo(bx, by, bx + bw, by, br);
      g.closePath();
      g.fill();
      g.fillStyle = '#20123f';
      g.font = 'bold 30px sans-serif';
      g.fillText('来挑战我', w / 2, 618);
      g.fillStyle = '#cfc2ef';
      g.font = '20px sans-serif';
      g.fillText('抖音搜索「牛熊闯关」', w / 2, 730);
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
        warmup: r.warmup || [],
        historyN: (r.history || []).length,
        note: (r.level && r.level.note) || '',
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
        this.stopRecording();
        this.idleTip = false;
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.playSfx(r.result.returnPct > 0 ? 'win' : 'lose');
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

  clickIndicator(name) {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!(st.optional || []).includes(name)) return;
    if (st.unlocked.includes(name)) {
      st.activeIndicator = name;
      this.log = '已切换指标：' + name;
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
      this.log = (r.source === 'free' ? '用掉本关免费提示，' : '消耗 1 个提示道具，') + '解锁 ' + name + '。';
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
        if (res && res.isEnded) this.claimAdItem(item, after);
        else { this.log = '视频没看完，没有领到道具'; this.draw(); }
      };
      ad.onClose(onClose);
      const show = ad.show();
      if (show && show.catch) {
        show.catch(() => ad.load().then(() => ad.show()).catch(() => {
          this.log = '广告加载失败，稍后再试';
          this.draw();
        }));
      }
    } catch (e) {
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

  replayLevel() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!st.items || Number(st.items.replay) <= 0) {
      this.openDialog({
        kind: 'ad',
        item: 'replay',
        title: '重演道具不足',
        text: '看一段激励视频可获得 1 个重演道具，看完自动到账。',
        ok: '看视频获取'
      });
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
    if (!st) return;
    const locked = (st.optional || []).filter(name => !st.unlocked.includes(name));
    if (!locked.length) {
      this.log = '可选指标都已解锁。';
      this.draw();
      return;
    }
    this.clickIndicator(locked[0]);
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
    this.text(label, x + w / 2, y + (h - (o.size || 12)) / 2 - 1, o.size || 12, o.color || C.ink, 'center', 'bold');
  }

  iconBubble(x, y, d, icon, opts) {
    const o = opts || {};
    this.fillRound(x, y + 3, d, d, d / 2, 'rgba(16,7,42,.42)');
    this.fillRound(x, y, d, d, d / 2, o.fill || 'rgba(255,255,255,.14)');
    this.strokeRound(x, y, d, d, d / 2, o.stroke || 'rgba(255,255,255,.34)', 2);
    this.text(icon, x + d / 2, y + d / 2 - (o.iconSize || 18) / 2 - 1, o.iconSize || 18, o.color || C.text, 'center', 'bold');
  }

  drawBackground() {
    const W = this.W, H = this.H;
    const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, '#4b2a8c');
    g.addColorStop(0.45, '#38206f');
    g.addColorStop(1, '#1c0d43');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.82, H * 0.12, 8, W * 0.82, H * 0.12, W * 0.65);
    glow.addColorStop(0, 'rgba(255,138,199,.28)');
    glow.addColorStop(0.55, 'rgba(122,215,255,.08)');
    glow.addColorStop(1, 'rgba(28,13,67,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 26; i++) {
      const x = (i * 71 + 13) % W;
      const y = (i * 47 + 37) % Math.max(1, H - 40);
      const s = 1 + (i % 4) * 0.5;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.10 + (i % 3) * 0.06) + ')';
      ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = 'rgba(255,216,77,.16)';
    ctx.beginPath(); ctx.arc(W - 36, 92, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd84d';
    ctx.beginPath(); ctx.arc(W - 36, 92, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.arc(W - 44, 84, 6, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.76);
    ctx.bezierCurveTo(W * 0.25, H * 0.68, W * 0.55, H * 0.86, W, H * 0.72);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();

    ctx.fillStyle = 'rgba(12,5,34,.28)';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.88);
    ctx.bezierCurveTo(W * 0.35, H * 0.80, W * 0.7, H * 0.95, W, H * 0.84);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  }

  draw() {
    const W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    this.drawBackground();

    this.hit = {};
    this.drawHeader();

    let y = this.topPad + 54;
    if (this.cfg.announcement) {
      const lines = this.wrap(this.cfg.announcement, W - 54, 12).slice(0, 2);
      const h = lines.length * 17 + 14;
      this.cartoonPanel(14, y, W - 28, h, 12, 'rgba(255,255,255,.12)', 'rgba(255,255,255,.25)');
      lines.forEach((l, i) => this.text(l, 26, y + 7 + i * 17, 12, '#f2e9ff'));
      y += h + 9;
    }

    this.drawLevel(y);
    y += 50;

    this.drawIndicatorBar(y);
    y += 48;

    const chartH = clamp(H - y - 208, 236, 392);
    this.chartRect = { x: 14, y, w: W - 28, h: chartH };
    this.drawChartPro(14, y, W - 28, chartH);
    y += chartH + 3;

    if (this.state && this.state.note) {
      const line = this.wrap(this.state.note, W - 46, 9)[0] || '';
      this.text('本关提示：' + line, 22, y, 9, 'rgba(255,255,255,.62)');
      y += 16;
    }

    this.drawDots(y);
    y += 23;

    this.drawStats(y);
    y += 48;
    this.drawItemDock(y);
    y += 61;

    const logY = Math.min(y, H - 60);
    this.drawLog(logY);
    this.text('历史形态训练，仅供娱乐，不构成投资建议。', W / 2, H - 18, 9, 'rgba(255,255,255,.42)', 'center');

    if (this.idleTip && !this.result && this.state) this.drawIdleTip();
    if (this.result) this.drawResult();
    if (this.error) this.drawError();
    if (this.busy && !this.state && !this.error) this.drawLoading();
    if (this.sidebar && this.sidebar.show) this.drawSidebar();
    if (this.dialog) this.drawDialog();
  }

  drawHeader() {
    const W = this.W;
    const t = this.topPad;
    this.fillRound(14, t, 40, 40, 14, 'rgba(255,255,255,.16)');
    this.strokeRound(14, t, 40, 40, 14, 'rgba(255,255,255,.38)', 2);
    this.text('🐻', 22, t + 5, 22, C.white);
    this.text(CONFIG.GAME_NAME, 62, t, 20, C.text, 'left', 'bold');
    this.text('看 K 线 · 做决策 · 闯关卡', 62, t + 24, 10, C.muted);

    const hints = this.state ? this.state.hints : 1;
    const bw = 38;
    let bx = W - 14 - bw;
    this.iconBubble(bx, t + 3, bw, this.bgmOn ? '🎵' : '🔇', {
      fill: this.bgmOn ? 'rgba(255,216,77,.22)' : 'rgba(255,255,255,.12)',
      stroke: this.bgmOn ? 'rgba(255,216,77,.72)' : 'rgba(255,255,255,.28)',
      iconSize: 17
    });
    this.hit.bgm = { x: bx, y: t + 3, w: bw, h: bw };

    bx -= bw + 6;
    this.iconBubble(bx, t + 3, bw, '💡', {
      fill: 'rgba(255,255,255,.14)',
      stroke: 'rgba(255,255,255,.30)',
      iconSize: 17
    });
    this.pill(bx + bw - 16, t - 2, 20, 16, String(hints), { fill: C.gold, size: 10, stroke: C.white, lw: 1 });
    this.hit.hints = { x: bx, y: t + 3, w: bw, h: bw };

    if (this.sidebar && this.sidebar.available) {
      bx -= 66;
      const active = this.sidebar.fromSidebar && !this.sidebar.claimed;
      this.pill(bx, t + 5, 60, 24, this.sidebar.claimed ? '已领取' : (active ? '领奖励' : '入口有奖'), {
        fill: active ? C.gold : 'rgba(255,255,255,.14)',
        color: active ? C.ink : C.text,
        size: 10,
        stroke: 'rgba(255,255,255,.35)'
      });
      this.hit.sidebar = { x: bx, y: t + 5, w: 60, h: 24 };
    }
  }

  drawLevel(y) {
    const W = this.W;
    const lv = this.state && this.state.level ? this.state.level : (this.levels[this.levelIndex] || null);
    const name = lv ? (lv.name || '') : '加载中';
    this.cartoonPanel(14, y, W - 28, 44, 16, 'rgba(48,28,100,.92)', 'rgba(255,255,255,.28)');
    this.pill(24, y + 9, 76, 26, '第 ' + (this.levelIndex + 1) + ' 关', { fill: C.gold, size: 12 });
    this.text(name, 112, y + 11, 17, C.text, 'left', 'bold');
    const total = this.state ? this.state.totalFrames : 5;
    const frame = this.state ? this.state.frame : 1;
    this.pill(W - 88, y + 10, 64, 24, frame + ' / ' + total + ' 跳', {
      fill: 'rgba(255,255,255,.14)', color: C.text, size: 10, stroke: 'rgba(255,255,255,.28)'
    });
  }

  // ---------- 新版图表：3D K 线 + 指标副图 + 成交量 ----------

  drawChartPro(x, y, w, h) {
    this.cartoonPanel(x, y, w, h, 20, 'rgba(37,22,82,.96)', 'rgba(255,255,255,.34)');
    const cs = this.state ? this.state.visible : [];
    if (!cs.length) {
      this.text('行情加载中…', x + w / 2, y + h / 2 - 8, 12, C.muted, 'center');
      return;
    }
    const n = cs.length;
    const histN = this.state.historyN || 0;
    const active = this.state.activeIndicator || '';
    const hasPane = ['MACD', 'KDJ', 'RSI'].includes(active);
    const topH = 24, actH = 40, volH = 38, paneH = 50, gap = 4;
    const actTop = y + h - actH - 5;
    const volTop = actTop - volH - 3;
    const volBot = volTop + volH;
    const mainTop = y + topH;
    const mainH = volTop - (hasPane ? paneH + gap : 2) - mainTop;
    const mainBot = mainTop + mainH;
    this.chartMainBottom = mainBot;
    const paneTop = mainBot + gap;
    const padL = 40, padR = 8;
    const pw = w - padL - padR;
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

    this.fillRound(x + 10, y + 3, w - 20, 18, 7, 'rgba(255,255,255,.10)');
    this.text('🎮 K 线训练场', x + 18, y + 4, 9, C.text, 'left', 'bold');
    this.text('日线 · 历史', x + 104, y + 4, 9, 'rgba(255,255,255,.56)');
    let lx = x + 172;
    [['MA5', '#ffd84d'], ['MA10', '#7ad7ff'], ['MA20', '#ff8ac7']].forEach(([label, color]) => {
      ctx.fillStyle = color;
      ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
      ctx.fillText(label, lx, y + 4);
      lx += 32;
    });
    if (active) {
      const names = { MACD: 'MACD', KDJ: 'KDJ', RSI: 'RSI', BOLL: 'BOLL', EXPMA: 'EXPMA' };
      this.pill(x + w - 62, y + 3, 52, 17, names[active] || active, {
        fill: 'rgba(255,216,77,.22)', color: C.gold, size: 9, stroke: 'rgba(255,216,77,.52)', lw: 1
      });
    }
    this.fillRound(x + 12, mainTop - 4, w - 24, mainH + 8, 12, 'rgba(20,10,48,.58)');
    this.strokeRound(x + 12, mainTop - 4, w - 24, mainH + 8, 12, 'rgba(255,255,255,.10)');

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
    ctx.fillRect(x + 8, volTop, w - 16, volH);
    this.text('VOL', x + padL + 2, volTop + 1, 8, 'rgba(160,178,210,.8)');
    const volBase = volBot - 4;
    const volMax = Math.max(vmax, ...all.volMa10.filter(v => v != null), 1);
    const volY = v => volBase - (v / volMax) * (volH - 12);
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      const cx = px(i);
      const vh = Math.max(1, (c.volume || 0) / volMax * (volH - 12));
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

    this.drawActionStrip(x, actTop, w, actH, px, n);

    ctx.fillStyle = 'rgba(150,168,198,.6)';
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
  }

  // 只保留一个决策键：空仓显示 ▲买入，持股显示 ▼卖出，紧贴最后一根 K 线下方
  drawActionStrip(x, y, w, h, px, n) {
    const st = this.state;
    if (!st) return;
    const p = st.portfolio || { shares: 0 };
    const holding = Number(p.shares || 0) > 0;
    const disabled = this.busy || !!this.result;
    const barW = Math.max(8, (w - 48) / Math.max(1, n));
    const chipW = clamp(barW * 3.2, 64, 86);
    const chipH = 28;
    const lastX = n ? px(n - 1) : x + w - 40;
    const cx = clamp(lastX - chipW + barW * 0.7, x + 8, x + w - chipW - 8);
    const cy = y + (h - chipH) / 2;

    const skipW = 50, skipH = 22;
    const sx = cx - skipW - 8;
    if (sx > x + 6) {
      this.fillRound(sx, cy + 3, skipW, skipH, 11, 'rgba(255,255,255,.10)');
      this.strokeRound(sx, cy + 3, skipW, skipH, 11, 'rgba(255,255,255,.26)', 1);
      this.text('⏭ 跳过', sx + skipW / 2, cy + 4, 9, C.muted, 'center', 'bold');
      if (!disabled) this.hit.skip = { x: sx, y: cy, w: skipW, h: skipH + 6 };
    }

    const label = holding ? '卖出' : '买入';
    const icon = holding ? '▼' : '▲';
    const col = holding ? C.green : C.red;
    this.fillRound(cx, cy + 2, chipW, chipH, 10, 'rgba(12,5,34,.45)');
    this.fillRound(cx, cy, chipW, chipH, 10, disabled ? 'rgba(255,255,255,.14)' : col);
    this.strokeRound(cx, cy, chipW, chipH, 10, disabled ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.72)', 2);
    this.text(icon, cx + 9, cy + 8, 13, disabled ? 'rgba(255,255,255,.4)' : C.white, 'left', 'bold');
    this.text(label, cx + chipW - 10, cy + 8, 11, disabled ? 'rgba(255,255,255,.4)' : C.white, 'right', 'bold');
    if (!disabled) this.hit[holding ? 'sell' : 'buy'] = { x: cx, y: cy - 2, w: chipW, h: chipH + 6 };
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
    const icons = { MACD: '🧮', KDJ: '🎯', RSI: '🔥', BOLL: '🎈', EXPMA: '⚡' };
    const chips = (st.optional || []).map(name => ({ name, icon: icons[name] || '✨' }));
    if (!chips.length) return;
    const gap = 5;
    const cw = Math.min(72, (W - 28 - gap * (chips.length - 1)) / Math.max(1, chips.length));
    const totalW = cw * chips.length + gap * (chips.length - 1);
    let x = 14 + Math.max(0, (W - 28 - totalW) / 2);
    chips.forEach(chip => {
      const active = st.activeIndicator === chip.name;
      const unlocked = st.unlocked.includes(chip.name);
      const freeLeft = Number(st.hints || 0) > 0;
      this.fillRound(x, y + 2, cw, 42, 14, active ? 'rgba(255,216,77,.94)' : (unlocked ? 'rgba(255,255,255,.16)' : 'rgba(17,8,44,.55)'));
      this.strokeRound(x, y + 2, cw, 42, 14, active ? C.white : (unlocked ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.14)'), 2);
      this.text(chip.icon, x + 7, y + 3, 13, active ? C.ink : C.text);
      this.text(chip.name, x + cw / 2, y + 22, 10, active ? C.ink : (unlocked ? C.text : C.dim), 'center', 'bold');
      const tag = active ? '' : (unlocked ? '✓' : (freeLeft ? '免费' : '🔒'));
      this.text(tag, x + cw - 6, y + 4, 8, active ? C.ink : (unlocked ? C.mint : C.gold), 'right', 'bold');
      this.hit['ind:' + chip.name] = { x, y: y + 2, w: cw, h: 42 };
      x += cw + gap;
    });
  }

  drawDots(y) {
    const total = this.state ? this.state.totalFrames : 5;
    const frame = this.state ? this.state.frame : 1;
    const W = this.W;
    const startX = 14 + 30;
    this.text('闯关进度', 15, y + 5, 9, C.muted);
    for (let i = 1; i <= total; i++) {
      const x = startX + (i - 1) * 27;
      const cls = i < frame ? { bg: 'rgba(255,255,255,.18)', line: 'rgba(255,255,255,.35)', fg: C.text }
        : i === frame ? { bg: C.gold, line: C.white, fg: C.ink }
        : { bg: 'rgba(17,8,44,.55)', line: 'rgba(255,255,255,.14)', fg: C.dim };
      this.fillRound(x, y, 23, 21, 9, cls.bg);
      this.strokeRound(x, y, 23, 21, 9, cls.line, 2);
      this.text(i, x + 11.5, y + 4, 10, cls.fg, 'center', i === frame ? 'bold' : 'normal');
    }
    this.text(frame + ' / ' + total, W - 15, y + 5, 9, C.muted, 'right');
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
      this.fillRound(x, y, sw, 42, 14, 'rgba(255,255,255,.12)');
      this.strokeRound(x, y, sw, 42, 14, 'rgba(255,255,255,.24)', 1.5);
      this.text(it.k, x + 10, y + 7, 9, C.muted);
      this.text(it.v, x + 10, y + 20, 15, it.c, 'left', 'bold');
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
    ctx.fillStyle = 'rgba(8,4,24,.78)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 40, 318);
    const lines = this.wrap(d.text || '', cw - 40, 12).slice(0, 6);
    const ch = 100 + lines.length * 18;
    const x = (W - cw) / 2, y = Math.max(56, (H - ch) / 2);
    this.cartoonPanel(x, y, cw, ch, 22, 'rgba(55,32,116,.98)', 'rgba(255,255,255,.46)');
    this.text(d.title || '', W / 2, y + 16, 16, C.text, 'center', 'bold');
    lines.forEach((l, i) => this.text(l, x + 20, y + 46 + i * 18, 12, '#e8dffb'));
    const by = y + ch - 54;
    const two = d.cancel !== false;
    const bw = two ? (cw - 52) / 2 : cw - 40;
    if (two) {
      this.fillRound(x + 20, by, bw, 38, 13, 'rgba(255,255,255,.14)');
      this.strokeRound(x + 20, by, bw, 38, 13, 'rgba(255,255,255,.30)', 1.5);
      this.text('取消', x + 20 + bw / 2, by + 11, 13, C.text, 'center', 'bold');
      this.hit.dlgCancel = { x: x + 20, y: by, w: bw, h: 38 };
    }
    const okX = two ? x + 32 + bw : x + 20;
    this.fillRound(okX, by, bw, 38, 13, C.gold);
    this.strokeRound(okX, by, bw, 38, 13, C.white, 2);
    this.text(d.ok || '确定', okX + bw / 2, by + 11, 13, C.ink, 'center', 'bold');
    this.hit.dlgOk = { x: okX, y: by, w: bw, h: 38 };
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
      this.text(it.label, x + d / 2, y + d - 15, 8, n > 0 ? C.text : C.dim, 'center', 'bold');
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
    this.fillRound(14, y, W - 28, 42, 16, 'rgba(255,255,255,.12)');
    this.strokeRound(14, y, W - 28, 42, 16, 'rgba(255,255,255,.26)', 1.5);
    this.fillRound(24, y + 9, 26, 26, 13, 'rgba(255,216,77,.22)');
    this.text('🐻', 28, y + 12, 15, C.white);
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
    ctx.fillStyle = 'rgba(12,5,34,.80)';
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
    const cw = Math.min(W - 32, 352);
    const ch = 412;
    const x = (W - cw) / 2, y = Math.max(26, (H - ch) / 2);
    this.cartoonPanel(x, y, cw, ch, 26, 'rgba(55,32,116,.97)', 'rgba(255,255,255,.48)');

    this.text('🎉 闯关完成！', W / 2, y + 18, 23, C.text, 'center', 'bold');
    this.text('第 ' + (this.levelIndex + 1) + ' 关 · ' + (r.levelName || '') + ' · ' + (r.pattern || ''), W / 2, y + 50, 10, C.muted, 'center');

    const stars = '★'.repeat(Math.max(0, r.stars)) + '☆'.repeat(Math.max(0, 5 - r.stars));
    this.text(stars, W / 2, y + 72, 30, C.gold, 'center');
    this.text('本关理论最大 +' + fmt(r.maxReturnPct) + '%', W / 2, y + 113, 10, C.muted, 'center');

    const boxW = (cw - 54) / 2;
    const bx1 = x + 18, bx2 = x + 18 + boxW + 18;
    this.fillRound(bx1, y + 134, boxW, 62, 16, 'rgba(255,255,255,.12)');
    this.strokeRound(bx1, y + 134, boxW, 62, 16, 'rgba(255,255,255,.28)', 1.5);
    this.fillRound(bx2, y + 134, boxW, 62, 16, 'rgba(255,255,255,.12)');
    this.strokeRound(bx2, y + 134, boxW, 62, 16, 'rgba(255,255,255,.28)', 1.5);
    this.text('你的收益', bx1 + boxW / 2, y + 142, 9, C.muted, 'center');
    this.text((r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%', bx1 + boxW / 2, y + 158, 21, r.returnPct >= 0 ? C.red : C.green, 'center', 'bold');
    this.text('理论最大', bx2 + boxW / 2, y + 142, 9, C.muted, 'center');
    this.text('+' + fmt(r.maxReturnPct) + '%', bx2 + boxW / 2, y + 158, 21, C.gold, 'center', 'bold');

    const note = r.forcedClose
      ? '结束时仍持股，按最后一根 K 线收盘价强制结算。理论最大是“最低点买、最高点卖”的上限，不是收益承诺。'
      : '已按你的最后一次卖出结算。理论最大是“最低点买、最高点卖”的上限，不是收益承诺。';
    this.wrap(note, cw - 40, 10).slice(0, 3).forEach((l, i) =>
      this.text(l, x + 20, y + 204 + i * 15, 10, '#d9cef3'));

    const halfW = (cw - 50) / 2;
    this.fillRound(x + 18, y + 253, halfW, 44, 16, 'rgba(255,255,255,.16)');
    this.strokeRound(x + 18, y + 253, halfW, 44, 16, 'rgba(255,255,255,.38)', 2);
    this.hit.again = { x: x + 18, y: y + 253, w: halfW, h: 44 };
    this.text('🔄 再玩本关', x + 18 + halfW / 2, y + 264, 13, C.text, 'center', 'bold');

    const nx = x + 32 + halfW;
    this.fillRound(nx, y + 253, halfW, 44, 16, C.gold);
    this.strokeRound(nx, y + 253, halfW, 44, 16, C.white, 2);
    this.hit.next = { x: nx, y: y + 253, w: halfW, h: 44 };
    const nextLabel = this.levelIndex + 1 < this.levels.length ? '下一关 ➡' : '回到第 1 关';
    this.text(nextLabel, nx + halfW / 2, y + 264, 13, C.ink, 'center', 'bold');

    const shareW = (cw - 50) / 2;
    const sx1 = x + 18, sx2 = x + 32 + shareW;
    this.fillRound(sx1, y + 303, shareW, 42, 16, 'rgba(255,138,199,.86)');
    this.strokeRound(sx1, y + 303, shareW, 42, 16, 'rgba(255,255,255,.62)', 2);
    this.hit.sharePic = { x: sx1, y: y + 303, w: shareW, h: 42 };
    this.text('🖼️ 分享战绩图', sx1 + shareW / 2, y + 313, 12, C.white, 'center', 'bold');

    this.fillRound(sx2, y + 303, shareW, 42, 16, 'rgba(122,215,255,.88)');
    this.strokeRound(sx2, y + 303, shareW, 42, 16, 'rgba(255,255,255,.62)', 2);
    this.hit.shareVideo = { x: sx2, y: y + 303, w: shareW, h: 42 };
    const videoLabel = this.videoPath ? '🎬 分享录屏' : (this.recording ? '🎬 录制中…' : '🎬 拍视频分享');
    this.text(videoLabel, sx2 + shareW / 2, y + 313, 12, C.white, 'center', 'bold');

    if (this.shareMsg) {
      this.text(this.shareMsg, W / 2, y + 352, 9, this.shareMsg.indexOf('失败') >= 0 ? '#ffb3c0' : C.mint, 'center');
    }
    this.text('本局收益只用于娱乐计分', W / 2, y + 378, 9, 'rgba(255,255,255,.45)', 'center');
  }

  drawError() {
    const W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(8,12,24,.86)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 40, 330);
    const ch = 210;
    const x = (W - cw) / 2, y = (H - ch) / 2;
    this.fillRound(x, y, cw, ch, 16, 'rgba(55,32,116,.98)');
    this.strokeRound(x, y, cw, ch, 16, 'rgba(255,255,255,.42)', 2);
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
    this.startAudioOnce();
    if (this.idleTip) {
      this.idleTip = false;
      this.draw();
    }
    this.resetIdle();
    if (this.dialog) {
      if (this.inside(this.hit.dlgCancel, x, y)) return this.closeDialog();
      if (this.inside(this.hit.dlgOk, x, y)) {
        const d = this.dialog;
        this.dialog = null;
        if (d.kind === 'unlock') return this.unlockIndicator(d.name);
        if (d.kind === 'ad') return this.watchAd(d.item, d.name ? () => this.unlockIndicator(d.name) : null);
        return this.draw();
      }
      return;
    }
    if (this.inside(this.hit.bgm, x, y)) return this.toggleBgm();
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
      if (this.inside(this.hit.again, x, y)) {
        this.startLevel(this.state.level.id);
      } else if (this.inside(this.hit.next, x, y)) {
        const nextIndex = (this.levelIndex + 1) % this.levels.length;
        this.startLevel(this.levels[nextIndex].id);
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
}

game = new Game();
if (typeof GameGlobal !== 'undefined') GameGlobal.__game = game;
