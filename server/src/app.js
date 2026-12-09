const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Store, normalizeStepBars } = require('./store');
const engine = require('./engine');
const market = require('./market');
const indicators = require('./indicators');
const {
  signToken, verifyToken, nowIso, round, weekKey, sanitizeNickname, defaultNickname
} = require('./util');

const MAX_BODY = 1024 * 1024;
const VERSION = '0.9.53';
const PUBLIC_DEMO = path.join(__dirname, '..', 'public', 'demo.html');
const PUBLIC_ADMIN = path.join(__dirname, '..', 'public', 'admin.html');
const PUBLIC_PREVIEW = path.join(__dirname, '..', 'public', 'preview.html');
const GAME_DIR = path.join(__dirname, '..', '..', 'douyin-game');

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let raw = '';
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('invalid json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

function createApp(options = {}) {
  const dataDir = options.dataDir || process.env.DATA_DIR || require('path').join(__dirname, '..', 'data');
  const levelsFile = options.levelsFile || process.env.LEVELS_FILE || require('path').join(__dirname, '..', 'data', 'levels.json');
  const secret = options.secret || process.env.TOKEN_SECRET || 'dev-secret-change-me';
  const mockLogin = options.mockLogin ?? (process.env.MOCK_LOGIN === '1');
  const adminPassword = options.adminPassword || process.env.ADMIN_PASSWORD || 'admin123';
  const appid = process.env.DOUYIN_APPID || '';
  const appsecret = process.env.DOUYIN_SECRET || '';
  const serviceMode = process.env.SERVICE_MODE || 'all';

  const store = new Store({ dataDir, levelsFile }).init();
  // 指标库参数下发到计算层：后台改完，玩家端与预览同时生效
  engine.setIndicatorLib(store.db.config.indicatorLib);

  function userAuth(req) {
    const payload = verifyToken(secret, bearer(req));
    if (!payload || payload.role !== 'user' || !payload.sub) return null;
    return store.user(payload.sub);
  }

  function adminAuth(req) {
    const payload = verifyToken(secret, bearer(req));
    if (!payload || payload.role !== 'admin') return null;
    return payload;
  }

  async function douyinCode2Session(code) {
    if (mockLogin) return `mock_${crypto.createHash('sha256').update(String(code)).digest('hex').slice(0, 16)}`;
    if (!appid || !appsecret) throw Object.assign(new Error('服务端未配置 DOUYIN_APPID / DOUYIN_SECRET'), { status: 500 });
    const url = `https://minigame.zijieapi.com/mgplatform/api/apps/jscode2session?appid=${encodeURIComponent(appid)}&secret=${encodeURIComponent(appsecret)}&code=${encodeURIComponent(code)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const data = await resp.json();
    if (data.error || !data.openid) {
      throw Object.assign(new Error(`抖音登录失败: ${data.error || data.errmsg || 'no openid'}`), { status: 401 });
    }
    return data.openid;
  }

  function publicConfig() {
    return {
      gameName: store.db.config.gameName || '牛熊闯关',
      announcement: store.db.config.announcement || '',
      leaderboardEnabled: Boolean(store.db.config.leaderboardEnabled),
      boardNote: store.db.config.boardNote || '',
      maintenance: Boolean(store.db.config.maintenance),
      adUnitId: store.db.config.adUnitId || '',
      adItemDailyCap: Number(store.db.config.adItemDailyCap) > 0 ? Number(store.db.config.adItemDailyCap) : 10
    };
  }

  function myStats(openid) {
    const results = store.resultsOf(openid);
    const byLevel = {};
    let totalStars = 0;
    let bestReturn = 0;
    for (const r of results) {
      const cur = byLevel[r.levelId] || { stars: 0, returnPct: -Infinity, firstReturnPct: null, firstStars: 0, firstAt: '', plays: 0, lastReturnPct: null, lastStars: 0, lastAt: '' };
      cur.stars = Math.max(cur.stars, r.stars);
      cur.returnPct = Math.max(cur.returnPct, r.returnPct);
      // 首次投资得分：这一关最早那一次的成绩
      if (!cur.firstAt || String(r.createdAt) < cur.firstAt) {
        cur.firstAt = String(r.createdAt);
        cur.firstReturnPct = r.returnPct;
        cur.firstStars = r.stars;
      }
      // 最新一次：总资产按每关最新收益率连续累乘，重演只替换这一关的因数
      if (!cur.lastAt || String(r.createdAt) >= cur.lastAt) {
        cur.lastAt = String(r.createdAt);
        cur.lastReturnPct = r.returnPct;
        cur.lastStars = r.stars;
      }
      cur.plays += 1;
      byLevel[r.levelId] = cur;
    }
    for (const l of store.activeLevels()) {
      const b = byLevel[l.id];
      if (b) {
        totalStars += b.stars;
        bestReturn = Math.max(bestReturn, b.returnPct);
      }
    }
    const user = store.user(openid) || {};
    const cash = store.cashOf(openid);
    // 个人战绩两个口径：最高得分（单局最高收益率）+ 首次投资得分（第一局）
    let bestRunPct = null, bestRunStars = 0, firstRunPct = null, firstRunStars = 0, firstAt = '';
    for (const r of results) {
      if (bestRunPct == null || r.returnPct > bestRunPct) { bestRunPct = r.returnPct; bestRunStars = r.stars; }
      if (!firstAt || String(r.createdAt) < firstAt) { firstAt = String(r.createdAt); firstRunPct = r.returnPct; firstRunStars = r.stars; }
    }
    return {
      totalStars,
      bestReturn: round(bestReturn, 2),
      bestRunPct: bestRunPct == null ? null : round(bestRunPct, 2),
      bestRunStars,
      firstRunPct: firstRunPct == null ? null : round(firstRunPct, 2),
      firstRunStars,
      byLevel,
      runs: results.length,
      cash: round(cash, 2),
      totalPnl: round(cash - engine.BASE_CASH, 2),
      totalReturnPct: round((cash - engine.BASE_CASH) / engine.BASE_CASH * 100, 2)
    };
  }

  function summaryOf(openid) {
    const s = myStats(openid);
    return {
      cash: s.cash,
      totalPnl: s.totalPnl,
      totalReturnPct: s.totalReturnPct,
      runs: s.runs,
      totalStars: s.totalStars,
      bestRunPct: s.bestRunPct,
      bestRunStars: s.bestRunStars,
      firstRunPct: s.firstRunPct,
      firstRunStars: s.firstRunStars,
      items: store.itemsOf(openid)
    };
  }

  // 榜单昵称脱敏：黄金分割0618 → 黄*****8
  function maskNick(name) {
    const s = String(name || '').trim() || '股友';
    const arr = Array.from(s);
    if (arr.length <= 1) return arr[0] || '股友';
    if (arr.length === 2) return arr[0] + '*';
    return arr[0] + '*****' + arr[arr.length - 1];
  }

  function rank(meOpenid) {
    const week = weekKey();
    const starMap = new Map();
    for (const r of store.db.results) {
      const levels = starMap.get(r.openid) || new Map();
      const old = levels.get(r.levelId) || 0;
      levels.set(r.levelId, Math.max(old, r.stars));
      starMap.set(r.openid, levels);
    }
    // 资金榜：按玩家累计总资产排序（每关最新收益率连续累乘）
    const cashList = Object.keys(store.db.users || {})
      .map(openid => {
        const u = store.db.users[openid] || {};
        const levels = starMap.get(openid);
        const cash = store.cashOf(openid, false);
        return {
          openid,
          nickname: u.nickname || '股友',
          avatar: u.avatar || '',
          cash: round(cash, 2),
          pnl: round(cash - engine.BASE_CASH, 2),
          plays: store.resultsOf(openid).length,
          stars: levels ? [...levels.values()].reduce((a, b) => a + b, 0) : 0,
          levels: levels ? levels.size : 0
        };
      })
      .filter(x => x.plays > 0)
      .sort((a, b) => b.cash - a.cash)
      .slice(0, 100)
      .map((x, i) => ({ rank: i + 1, ...x, nickname: maskNick(x.nickname), isMe: x.openid === meOpenid }));

    const starList = [...starMap.entries()]
      .map(([openid, levels]) => ({
        nickname: store.user(openid)?.nickname || '股友',
        avatar: store.user(openid)?.avatar || '',
        stars: [...levels.values()].reduce((a, b) => a + b, 0),
        levels: levels.size,
        openid,
        isMe: openid === meOpenid
      }))
      .sort((a, b) => b.stars - a.stars)
      .slice(0, 100)
      .map((x, i) => ({ rank: i + 1, ...x, nickname: maskNick(x.nickname) }));

    // 首次资金榜：只看每个人第一局结束时的总资产
    const firstMap = new Map();
    for (const r of store.db.results) {
      const cur = firstMap.get(r.openid);
      if (!cur || String(r.createdAt) < cur.at) {
        firstMap.set(r.openid, { at: String(r.createdAt), pct: Number(r.returnPct) || 0, stars: r.stars || 0 });
      }
    }
    const firstList = [...firstMap.entries()]
      .map(([openid, v]) => ({
        openid,
        nickname: store.user(openid)?.nickname || '股友',
        avatar: store.user(openid)?.avatar || '',
        cash: round(engine.BASE_CASH * (1 + v.pct / 100), 2),
        pnl: round(engine.BASE_CASH * v.pct / 100, 2),
        firstPct: round(v.pct, 2),
        stars: v.stars,
        isMe: openid === meOpenid
      }))
      .sort((a, b) => b.cash - a.cash)
      .slice(0, 100)
      .map((x, i) => ({ rank: i + 1, ...x, nickname: maskNick(x.nickname) }));

    // 城市榜：按用户填写的城市聚合总资产（没填写就归到「未填写」）
    const cityMap = new Map();
    for (const openid of Object.keys(store.db.users || {})) {
      const u = store.db.users[openid] || {};
      const city = String(u.city || '').trim() || '未填写';
      const cur = cityMap.get(city) || { city, cash: 0, players: 0, best: 0 };
      const cash = Number(u.cash) > 0 ? Number(u.cash) : engine.BASE_CASH;
      cur.cash += cash;
      cur.players += 1;
      cur.best = Math.max(cur.best, cash);
      cityMap.set(city, cur);
    }
    const cityList = [...cityMap.values()]
      .map(c => ({ city: c.city, cash: round(c.cash, 2), players: c.players, best: round(c.best, 2) }))
      .sort((a, b) => b.cash - a.cash)
      .slice(0, 100)
      .map((x, i) => ({ rank: i + 1, ...x }));

    // 好友榜：还没有好友关系授权，先用全服榜单占位，等接入关系链再替换
    const friendList = cashList.slice(0, 100);

    return {
      week,
      cash: cashList,
      returns: cashList,
      stars: starList,
      boards: { cash: cashList, stars: starList, firstCash: firstList, city: cityList, friends: friendList },
      me: store.user(meOpenid)?.nickname || '我'
    };
  }

  function validateLevel(level, opt) {
    if (!level || typeof level !== 'object') throw Object.assign(new Error('level 必须是对象'), { status: 400 });
    if (!/^L\d{3,6}$/.test(String(level.id || ''))) throw Object.assign(new Error('关卡 id 必须形如 L001'), { status: 400 });
    normalizeStepBars(level);
    if (!level.name || String(level.name).length > 20) throw Object.assign(new Error('关卡名 1~20 字'), { status: 400 });
    if (level.note !== undefined && String(level.note).length > 600) throw Object.assign(new Error('形态解读最多 600 字'), { status: 400 });
    if (level.story !== undefined && String(level.story).length > 300) throw Object.assign(new Error('关卡故事最多 300 字'), { status: 400 });
    if (level.kStory !== undefined && String(level.kStory).length > 800) throw Object.assign(new Error('K 线故事解读最多 800 字'), { status: 400 });
    if (!Array.isArray(level.candles) || level.candles.length < 10) throw Object.assign(new Error('K 线不足 10 根'), { status: 400 });
    for (const c of level.candles) {
      if (!c.date || !Number.isFinite(c.open) || !Number.isFinite(c.close) || !Number.isFinite(c.high) || !Number.isFinite(c.low)) {
        throw Object.assign(new Error(`K 线字段非法: ${c.date || '?'}`), { status: 400 });
      }
      if (c.high < Math.max(c.open, c.close) || c.low > Math.min(c.open, c.close)) {
        throw Object.assign(new Error(`K 线高低价矛盾: ${c.date}`), { status: 400 });
      }
    }
    if (!Array.isArray(level.indicators)) {
      throw Object.assign(new Error('indicators 必须是数组'), { status: 400 });
    }
    if (level.indicators.length < 1 || level.indicators.length > 5) {
      throw Object.assign(new Error('每关可选 1~5 个指标'), { status: 400 });
    }
    const unknownInd = level.indicators.filter(id => !indicators.meta(id));
    if (unknownInd.length) {
      throw Object.assign(new Error(`未知指标：${unknownInd.join('、')}`), { status: 400 });
    }
    if (Number(level.hints) < 0 || Number(level.hints) > 10) {
      throw Object.assign(new Error('提示次数必须在 0~10'), { status: 400 });
    }
    try {
      engine.sliceLevel(level); // 校验 start/end/背景/每跳根数/总根数
    } catch (e) {
      e.status = 400;
      throw e;
    }
    // 指标预热体检：可见区间「第一根」就要有值，不能只在区间里values都有
    // （老关卡只存了窗口级几十根 K 线时，BOLL 前 19 根、量比前 4 根都是空，看起来就是「开头缺几天」）
    if (opt && opt.skipWarmup) return;
    const short = warmupShortfall(level);
    if (short.length) {
      throw Object.assign(new Error(
        `这些指标在可见区间第一根还没有数值：${short.map(x => x.id + '（缺 ' + x.lack + ' 根前置）').join('、')}。` +
        `原因：本关存的 K 线在开始日之前只有 ${short[0].have} 根预热，指标需要 ${short[0].need} 根。` +
        `请点「回补历史 K 线」或重新预览保存，系统会自动补足前置 K 线。`
      ), { status: 400 });
    }
  }

  // 预热体检：返回 [{id, have, need, lack}]，空数组表示每根可见 K 线（含左端第一根）指标都有值
  function warmupShortfall(level) {
    const out = [];
    let sl;
    try { sl = engine.sliceLevel(level); } catch (e) { return out; }
    const pack = indicators.computeFor(level.candles, level.indicators);
    const from = sl.offset;
    const to = Math.min(level.candles.length, sl.offset + sl.before + sl.play.length);
    if (to <= from) return out;
    for (const id of level.indicators) {
      const it = pack[String(id).toUpperCase()];
      if (!it) { out.push({ id, have: from, need: indicators.warmupBars([id]), lack: 0 }); continue; }
      // 第一根可见 K 线上，该指标每个键都必须有值
      const missing = it.keys.some(k => {
        const arr = it.series[k.k] || [];
        const v = arr[from];
        return !(v !== null && v !== undefined && Number.isFinite(v));
      });
      if (missing) {
        const need = indicators.warmupBars([id]);
        out.push({ id, have: from, need, lack: Math.max(0, need - from) });
      }
    }
    return out;
  }

  // 服务端自愈：按关卡记录的时间窗口重抓一次（会带足指标预热），返回新 candles
  async function refetchCandles(level) {
    const code = level.source && level.source.code;
    if (!/^\d{6}$/.test(String(code || ''))) throw Object.assign(new Error('这关没记录股票代码，无法自动回补'), { status: 400 });
    const data = await market.preview({
      code,
      start: level.start,
      end: level.end,
      before: level.before,
      frames: level.frames,
      stepBars: level.stepBars,
      indicators: level.indicators,
      layout: level.layout || 'inside',
      lib: store.db.config.indicatorLib
    });
    return data;
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;

    // 云端拆成 game-api / admin-api 两个服务时，用 SERVICE_MODE 隔离路由。
    // all = 本地开发；game = 只暴露玩家接口；admin = 只暴露后台接口。
    const isAdminPath = path === '/admin' || path.startsWith('/api/admin/');
    if (serviceMode === 'game' && isAdminPath) {
      return send(res, 404, { error: 'not found' });
    }
    if (serviceMode === 'admin' && !isAdminPath && path !== '/api/health' && path !== '/v1/ping') {
      return send(res, 404, { error: 'not found' });
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS'
      });
      return res.end();
    }

    if (req.method === 'GET' && path === '/v1/ping') {
      return send(res, 200, { ok: true, service: 'stock-god' });
    }

    if (req.method === 'GET' && path === '/api/health') {
      return send(res, 200, {
        ok: true,
        service: 'stock-god',
        game: '牛熊闯关',
        version: VERSION,
        levels: store.activeLevels().length,
        activeLevels: store.playableLevels().length,
        week: weekKey(),
        mode: mockLogin ? 'mock' : 'douyin',
        time: nowIso()
      });
    }

    if (req.method === 'GET' && path === '/api/config') {
      return send(res, 200, publicConfig());
    }

    if (req.method === 'POST' && path === '/api/login') {
      const body = await readBody(req);
      if (!body.code) return send(res, 400, { error: '缺少 code' });
      const openid = await douyinCode2Session(body.code);
      const nickname = sanitizeNickname(body.nickname) || store.user(openid)?.nickname || defaultNickname(openid);
      const user = store.ensureUser(openid, nickname);
      const token = signToken(secret, { role: 'user', sub: openid }, 7 * 24 * 3600);
      return send(res, 200, { token, user: { nickname: user.nickname } });
    }

    if (req.method === 'POST' && path === '/api/profile') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const profile = store.setProfile(user.openid, body);
      return send(res, 200, { ok: true, user: profile });
    }

    if (req.method === 'GET' && path === '/api/me') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const stats = myStats(user.openid);
      return send(res, 200, {
        user: { nickname: user.nickname },
        stats: { totalStars: stats.totalStars, bestReturn: stats.bestReturn, playedLevels: Object.keys(stats.byLevel).length, totalLevels: store.levels.length },
        levels: stats.byLevel
      });
    }

    if (req.method === 'POST' && path === '/api/sidebar/reward') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const result = store.claimSidebarReward(user.openid);
      return send(res, 200, {
        ok: true,
        already: result.already,
        reward: result.reward || null,
        items: result.items
      });
    }

    if (req.method === 'GET' && path === '/api/items') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      return send(res, 200, { items: store.itemsOf(user.openid) });
    }

    // 激励视频看完后发道具；客户端在 onClose(isEnded) 后调用
    if (req.method === 'POST' && path === '/api/items/ad') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const r = store.grantAdItem(user.openid, body.type);
      if (!r.ok) return send(res, 429, { error: r.error, items: r.items, cap: !!r.cap });
      return send(res, 200, { ok: true, items: r.items, left: r.left });
    }

    if (req.method === 'GET' && path === '/api/levels') {      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      await store.refreshLevels();
      const stats = myStats(user.openid);
      return send(res, 200, {
        levels: store.playableLevels().map(l => {
          const b = stats.byLevel[l.id];
          return {
            ...store.publicLevel(l),
            bestStars: b ? b.stars : 0,
            bestReturn: b ? round(b.returnPct, 2) : null,
            firstReturn: b && b.firstReturnPct != null ? round(b.firstReturnPct, 2) : null,
            firstStars: b ? b.firstStars : 0,
            lastReturn: b && b.lastReturnPct != null ? round(b.lastReturnPct, 2) : null,
            lastStars: b ? b.lastStars : 0,
            plays: b ? b.plays : 0
          };
        }),
        summary: summaryOf(user.openid)
      });
    }

    if (req.method === 'POST' && path === '/api/run/start') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      if (store.db.config.maintenance) return send(res, 503, { error: '维护中，稍后再来' });
      const body = await readBody(req);
      await store.refreshLevels();
      const level = store.getPlayableLevel(body.levelId);
      if (!level) return send(res, 404, { error: '关卡不存在或还没启用' });
      const me = store.user(user.openid) || {};
      const startCash = store.startCashFor(user.openid, level.id);
      const run = engine.createRun(level, user.openid, startCash);
      store.saveRun(run);
      const payload = engine.startPayload(run, level);
      payload.items = store.itemsOf(user.openid);
      payload.summary = summaryOf(user.openid);
      return send(res, 200, payload);
    }

    if (req.method === 'POST' && path === '/api/run/hint') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const run = store.getRun(body.runId);
      if (!run || run.openid !== user.openid) return send(res, 404, { error: '对局不存在' });
      const level = store.getLevel(run.levelId);
      if (!level) return send(res, 404, { error: '关卡不存在' });
      const name = String(body.indicator || '').toUpperCase();
      const optional = (level.indicators || []).filter(x => !['MA', 'VOL', 'K'].includes(x));
      if (!optional.includes(name)) return send(res, 400, { error: '该关卡没有这个可选指标' });
      run.unlocked = run.unlocked || [];
      if (run.unlocked.includes(name)) {
        return send(res, 200, { hints: run.hints, unlocked: run.unlocked, items: store.itemsOf(user.openid), free: true });
      }
      let source = 'free';
      if (Number(run.hints || 0) > 0) {
        run.hints = Number(run.hints) - 1;
      } else if (store.takeItem(user.openid, 'hint')) {
        source = 'item';
      } else {
        return send(res, 409, { error: '提示次数和提示道具都不足', code: 'HINT_EMPTY', items: store.itemsOf(user.openid) });
      }
      run.unlocked.push(name);
      store.saveRun(run);
      return send(res, 200, { hints: run.hints, unlocked: run.unlocked, items: store.itemsOf(user.openid), source });
    }

    if (req.method === 'POST' && path === '/api/run/undo') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const run = store.getRun(body.runId);
      if (!run || run.openid !== user.openid) return send(res, 404, { error: '对局不存在' });
      const level = store.getLevel(run.levelId);
      if (!level) return send(res, 404, { error: '关卡不存在' });
      if (run.status === 'finished') return send(res, 409, { error: '本局已结束，不能反悔' });
      if (!run.prev) return send(res, 409, { error: '没有可反悔的操作', code: 'NO_UNDO' });
      if (!store.takeItem(user.openid, 'undo')) {
        return send(res, 409, { error: '反悔道具不足', code: 'ITEM_EMPTY', items: store.itemsOf(user.openid) });
      }
      const prev = run.prev;
      run.stepIndex = prev.stepIndex;
      run.visibleEnd = prev.visibleEnd || 0;
      run.cash = prev.cash;
      run.shares = prev.shares;
      run.cost = prev.cost;
      run.steps = prev.steps;
      run.forcedClose = prev.forcedClose;
      run.status = 'playing';
      delete run.prev;
      delete run.resultId;
      delete run.finishedAt;
      run.updatedAt = new Date().toISOString();
      store.saveRun(run);
      const start = run.stepStarts[run.stepIndex];
      const count = run.stepBars[run.stepIndex];
      const group = run.play.slice(start, start + count);
      return send(res, 200, {
        frame: run.stepIndex + 1,
        totalFrames: run.stepBars.length,
        totalBars: run.totalBars,
        stepBars: run.stepBars,
        group: [],
        visiblePlay: run.play.slice(0, run.visibleEnd || 0).map(c => engine.publicCandle(c, level)),
        portfolio: engine.portfolio(run),
        hints: run.hints,
        unlocked: run.unlocked,
        items: store.itemsOf(user.openid)
      });
    }

    if (req.method === 'POST' && path === '/api/items/use') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const type = String(body.type || '');
      if (!['hint', 'undo', 'replay'].includes(type)) return send(res, 400, { error: '道具有误' });
      if (!store.takeItem(user.openid, type)) {
        return send(res, 409, { error: '道具不足', code: 'ITEM_EMPTY', items: store.itemsOf(user.openid) });
      }
      return send(res, 200, { ok: true, items: store.itemsOf(user.openid) });
    }

    if (req.method === 'POST' && path === '/api/run/item') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const run = store.getRun(body.runId);
      if (!run || run.openid !== user.openid) return send(res, 404, { error: '对局不存在' });
      if (body.item !== 'replay') return send(res, 400, { error: '道具有误' });
      if (run.status === 'finished') return send(res, 409, { error: '本局已结束' });
      if (!store.takeItem(user.openid, 'replay')) {
        return send(res, 409, { error: '重演道具不足', code: 'ITEM_EMPTY', items: store.itemsOf(user.openid) });
      }
      return send(res, 200, { ok: true, items: store.itemsOf(user.openid) });
    }

    // 中途退出自动结算：做过至少一次决策才结算，避免刚进关就退也计一局
    if (req.method === 'POST' && path === '/api/run/abandon') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const run = store.getRun(body.runId);
      if (!run || run.openid !== user.openid) return send(res, 404, { error: '对局不存在' });
      const level = store.getLevel(run.levelId);
      if (!level) return send(res, 404, { error: '关卡不存在' });
      if (run.status === 'finished') {
        const old = store.db.results.find(r => r.id === run.resultId);
        if (old) {
          return send(res, 200, {
            done: true, earlyExit: true, playedBars: run.totalBars,
            result: engine.resultPayload(old, level, run), summary: summaryOf(user.openid)
          });
        }
        return send(res, 409, { error: '对局已结束' });
      }
      if (Number(run.stepIndex) <= 0) {
        return send(res, 409, { error: '还没有做任何操作，不结算', code: 'NO_ACTION' });
      }
      const { result, playedBars } = engine.abandon(run);
      store.finishRun(run, result);
      const me = store.user(user.openid);
      if (me) { me.cash = result.equity; store.saveDb(); }
      return send(res, 200, {
        done: true,
        earlyExit: true,
        playedBars,
        result: engine.resultPayload(result, level, run),
        summary: summaryOf(user.openid)
      });
    }

    if (req.method === 'POST' && path === '/api/run/step') {
      const user = userAuth(req);
      if (!user) return send(res, 401, { error: '未登录' });
      const body = await readBody(req);
      const run = store.getRun(body.runId);
      if (!run || run.openid !== user.openid) return send(res, 404, { error: '对局不存在' });
      const level = store.getLevel(run.levelId);
      if (!level) return send(res, 404, { error: '关卡不存在' });

      if (run.status === 'finished') {
        const result = store.db.results.find(r => r.id === run.resultId);
        if (result) return send(res, 200, { done: true, result: engine.resultPayload(result, level, run), summary: summaryOf(user.openid) });
        return send(res, 409, { error: '对局已结束' });
      }

      if (Number(body.frame) !== run.stepIndex + 1) {
        return send(res, 409, { error: '帧号不匹配', expected: run.stepIndex + 1 });
      }

      try {
        const { done, revealStart, revealCount, price: fillPrice } = engine.applyAction(run, body.action);
        if (done) {
          // 结算前先记下持仓：最后一跳预览时按钮要显示「卖」，空仓显示「→」
          const holdingAtEnd = Number(run.shares) > 0;
          const result = engine.calculateResult(run);
          store.finishRun(run, result);
          // 关卡收益累加到账户：下一关的起点就是这关结算后的总资产
          const me = store.user(user.openid);
          if (me) {
            me.cash = result.equity;
            store.saveDb();
          }
          // 最后一跳也先把这几根 K 线交给客户端预览，玩家再点一次才看结算页
          const finalGroup = run.play.slice(revealStart || 0, (revealStart || 0) + (revealCount || 0));
          return send(res, 200, {
            done: true,
            final: true,
            holding: holdingAtEnd,
            frame: run.stepIndex + 1,
            totalFrames: run.stepBars.length,
            totalBars: run.totalBars,
            stepBars: run.stepBars,
            group: finalGroup.map(c => engine.publicCandle(c, level)),
            fillPrice: fillPrice == null ? null : fillPrice,
            portfolio: engine.portfolio(run),
            result: engine.resultPayload(result, level, run),
            summary: summaryOf(user.openid)
          });
        }
        store.saveRun(run);
        // 动作提交后才揭示这一跳：group 是刚走出来的这 N 根
        const group = run.play.slice(revealStart || 0, (revealStart || 0) + (revealCount || 0));
        return send(res, 200, {
          done: false,
          frame: run.stepIndex + 1,
          totalFrames: run.stepBars.length,
          totalBars: run.totalBars,
          stepBars: run.stepBars,
          group: group.map(c => engine.publicCandle(c, level)),
          candle: group.length ? engine.publicCandle(group[0], level) : null,
          fillPrice: fillPrice == null ? null : fillPrice,
          portfolio: engine.portfolio(run)
        });
      } catch (e) {
        if (e.code) return send(res, 409, { error: e.message, code: e.code });
        throw e;
      }
    }

    if (req.method === 'GET' && path === '/api/rank') {
      const user = userAuth(req);
      const data = rank(user?.openid || null);
      if (user) {
        data.me = {
          weekRank: data.returns.find(x => x.isMe)?.rank || null,
          starsRank: data.stars.find(x => x.isMe)?.rank || null,
          ...myStats(user.openid)
        };
      }
      for (const list of [data.returns, data.stars, ...Object.values(data.boards || {})]) {
        for (const item of list) delete item.openid;
      }
      return send(res, 200, data);
    }

    if (req.method === 'POST' && path === '/api/admin/login') {
      const body = await readBody(req);
      const given = String(body.password || '');
      const expect = adminPassword;
      const ok = given.length === expect.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expect));
      if (!ok) return send(res, 401, { error: '密码错误' });
      const token = signToken(secret, { role: 'admin', sub: 'admin' }, 12 * 3600);
      return send(res, 200, { token });
    }

    if (path.startsWith('/api/admin/')) {
      if (!adminAuth(req)) return send(res, 401, { error: '管理员未登录' });

      if (req.method === 'GET' && path === '/api/admin/overview') {
        return send(res, 200, {
          users: Object.keys(store.db.users).length,
          runs: Object.keys(store.db.runs).length,
          results: store.db.results.length,
          levels: store.activeLevels().length,
          config: store.db.config,
          recent: store.db.results.slice(-10).reverse().map(r => ({
            nickname: store.user(r.openid)?.nickname || '股友',
            levelId: r.levelId,
            returnPct: r.returnPct,
            stars: r.stars,
            createdAt: r.createdAt
          }))
        });
      }

      if (req.method === 'GET' && path === '/api/admin/market/datasets') {
        const dir = require('path').join(store.dataDir, 'market');
        const join = require('path').join;
        let files = [];
        try {
          files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => {
            const full = join(dir, f);
            let meta = {};
            try { meta = JSON.parse(fs.readFileSync(full, 'utf8')); } catch {}
            return {
              file: f,
              bytes: fs.statSync(full).size,
              symbol: meta.symbol || '',
              name: meta.name || '',
              start: meta.start || '',
              end: meta.end || '',
              before: meta.before || 0,
              fetchedAt: meta.fetchedAt || ''
            };
          });
        } catch {}
        return send(res, 200, { datasets: files.sort((a, b) => String(b.fetchedAt).localeCompare(String(a.fetchedAt))) });
      }

      if (req.method === 'POST' && path === '/api/admin/market/preview') {
        const body = await readBody(req);
        const data = await market.preview({
          code: body.code,
          start: body.start,
          end: body.end,
          before: body.before,
          stepBars: body.stepBars,
          indicators: body.indicators,
          layout: body.layout,
          dataDir: store.dataDir,
          lib: store.db.config.indicatorLib
        });
        return send(res, 200, data);
      }

      // 服务器出口体检：哪家行情源能通，直接告诉后台，不用靠猜
      if (req.method === 'GET' && path === '/api/admin/market/ping') {
        const code = /^\d{6}$/.test(String(url.searchParams.get('code') || '')) ? url.searchParams.get('code') : '600519';
        const r = await market.ping(code);
        return send(res, 200, r);
      }

      // 指标库：清单 + 参数（后台勾选列表、客户端 Tab、指标库配置页都读这一份）
      if (req.method === 'GET' && path === '/api/admin/indicators') {
        return send(res, 200, { indicators: indicators.list(store.db.config.indicatorLib), max: 5 });
      }

      // 保存指标库参数：{ lib: { MACD: { enabled, params:{fast,slow,sig} } } }
      if (req.method === 'POST' && path === '/api/admin/indicators') {
        const body = await readBody(req);
        const input = (body && body.lib) || {};
        const clean = { ...(store.db.config.indicatorLib || {}) };
        for (const rawId of Object.keys(input)) {
          const id = String(rawId || '').toUpperCase();
          if (!indicators.meta(id)) continue;
          const conf = input[rawId] || {};
          const prev = clean[id] || {};
          const params = { ...(prev.params || {}) };
          for (const k of Object.keys(conf.params || {})) {
            const n = Number(conf.params[k]);
            if (Number.isFinite(n) && n > 0 && n <= 500) params[k] = n;
          }
          clean[id] = { ...prev, ...(conf.enabled === undefined ? {} : { enabled: !!conf.enabled }), params };
        }
        store.updateConfig({ indicatorLib: clean });
        engine.setIndicatorLib(clean);
        return send(res, 200, { ok: true, indicators: indicators.list(clean), max: 5 });
      }

      // 恢复默认参数：清空整份指标库配置
      if (req.method === 'POST' && path === '/api/admin/indicators/reset') {
        store.updateConfig({ indicatorLib: {} });
        engine.setIndicatorLib({});
        return send(res, 200, { ok: true, indicators: indicators.list({}), max: 5 });
      }

      // 关卡排序：运营要把新关放到第一关，只改顺序不改 ID
      if (req.method === 'POST' && path === '/api/admin/levels/reorder') {
        const body = await readBody(req);
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
        if (!ids.length) return send(res, 400, { error: 'ids 不能为空' });
        await store.pullLevelsBeforeWrite();
        const before = store.activeLevels().map(l => l.id).join(',');
        if (!store.reorderLevels(ids)) return send(res, 400, { error: '排序失败：关卡集合不一致' });
        return send(res, 200, {
          ok: true,
          before,
          levels: store.activeLevels().map(({ candles, ...rest }) => ({ ...rest }))
        });
      }

      // 逐关核对：把指定关卡标记生效 / 未生效（玩家端只下发生效的关卡）
      if (req.method === 'POST' && path === '/api/admin/levels/active') {
        const body = await readBody(req);
        let ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
        if (body.id) ids = [String(body.id)];
        if (!ids.length) return send(res, 400, { error: 'ids 不能为空' });
        // 勾选可能连点几十次，这里不走"写前强制重拉"（那会每次拉 11MB），
        // 只用 15 秒节流的 HEAD 检查换个 ETag，真有人改过再拉。
        await store.refreshLevels();
        const changed = store.setLevelsActive(ids, !!body.active);
        return send(res, 200, {
          ok: true,
          changed,
          activeLevels: store.playableLevels().length,
          total: store.activeLevels().length
        });
      }

      if (req.method === 'GET' && path.startsWith('/api/admin/levels/')) {
        const id = decodeURIComponent(path.slice('/api/admin/levels/'.length));
        const level = store.getLevel(id);
        if (!level) return send(res, 404, { error: '关卡不存在' });
        const win = engine.sliceLevel(level);
        const lib = store.db.config.indicatorLib;
        const picked = (level.indicators || []).filter(id => indicators.meta(id)).slice(0, 5);
        return send(res, 200, {
          level,
          indicators: indicators.computeAll(level.candles),
          picked,
          pickedMeta: picked.map(id => indicators.meta(id, lib && lib[id] && lib[id].params)),
          ind: indicators.computeFor(level.candles, picked, lib),
          indStart: win.offset,
          before: win.before,
          offset: win.offset,
          snapshot: indicators.snapshot(level.candles),
          play: win.play
        });
      }

      if (req.method === 'GET' && path === '/api/admin/levels') {
        await store.refreshLevels();
        const trash = store.deletedLevels().map(({ candles, ...rest }) => ({
          ...rest,
          totalBars: rest.stepBars ? rest.stepBars.reduce((a, b) => a + b, 0) : rest.frames
        }));
        return send(res, 200, {
          levels: store.activeLevels().map(({ candles, ...rest }) => ({ ...rest, totalBars: rest.stepBars ? rest.stepBars.reduce((a, b) => a + b, 0) : rest.frames })),
          trash
        });
      }

      if (req.method === 'POST' && path === '/api/admin/levels') {
        const body = await readBody(req);
        let level = body.level;
        validateLevel(level, { skipWarmup: true });
        // 指标预热不足（老关卡 / 改了起止时间）先自动补抓一次，补完再校验，避免「开头几天指标是空的」
        let healed = null;
        if (warmupShortfall(level).length) {
          try {
            const data = await refetchCandles(level);
            const next = { ...level, candles: data.candles };
            validateLevel(next);
            level = next;
            healed = { candles: data.candles.length, warmupNeed: data.warmupNeed, warmupActual: data.warmupActual, source: data.source };
          } catch (e) {
            e.status = e.status || 400;
            throw Object.assign(new Error('指标预热不足，自动回补失败：' + e.message), { status: 400 });
          }
        }
        await store.pullLevelsBeforeWrite();
        const dead = store.getAnyLevel(level && level.id);
        if (dead && dead.deleted) return send(res, 400, { error: `ID ${level.id} 在回收站里，先恢复它，或换个 ID` });
        store.upsertLevel(level);
        return send(res, 200, { ok: true, levels: store.activeLevels().length, healed });
      }

      // 批量导入：一次校验、一次落盘；逐条回执哪些没进来
      if (req.method === 'POST' && path === '/api/admin/levels/bulk') {
        const body = await readBody(req);
        const list = Array.isArray(body.levels) ? body.levels : [];
        if (!list.length) return send(res, 400, { error: 'levels 不能为空' });
        await store.pullLevelsBeforeWrite();
        const good = [];
        const failed = [];
        for (const lv of list) {
          try {
            validateLevel(lv, { skipWarmup: true });
            const short = warmupShortfall(lv);
            if (short.length) throw Object.assign(new Error('指标预热不足：' + short.map(x => x.id + ' 缺 ' + x.lack + ' 根').join('、')), { status: 400 });
            const dead = store.getAnyLevel(lv.id);
            if (dead && dead.deleted) throw Object.assign(new Error(`ID ${lv.id} 在回收站里`), { status: 400 });
            good.push(lv);
          } catch (e) {
            failed.push({ id: (lv && lv.id) || '', name: (lv && lv.name) || '', seq: (lv && lv.seq) || '', error: e.message });
          }
        }
        if (good.length) store.upsertLevels(good);
        return send(res, 200, { ok: true, imported: good.length, failed: failed.length, failures: failed, levels: store.activeLevels().length });
      }

      // 一键回补全部关卡：只补 K 线，不动其它字段
      if (req.method === 'POST' && path === '/api/admin/levels/refetch-all') {
        await store.refreshLevels();
        const results = [];
        for (const lv of store.activeLevels().slice()) {
          try {
            const data = await refetchCandles(lv);
            const next = { ...lv, candles: data.candles };
            validateLevel(next);
            await store.pullLevelsBeforeWrite();
            store.upsertLevel(next);
            results.push({ id: lv.id, ok: true, candles: data.candles.length, warmupNeed: data.warmupNeed, warmupActual: data.warmupActual, source: data.source });
          } catch (e) {
            results.push({ id: lv.id, ok: false, error: e.message });
          }
        }
        const okN = results.filter(r => r.ok).length;
        return send(res, 200, { ok: true, total: results.length, healed: okN, results });
      }

      // 老关卡回补：按原 start/end 重抓行情（含指标预热的前置 K 线），指标从第一根起就有值
      if (req.method === 'POST' && /^\/api\/admin\/levels\/[^/]+\/refetch$/.test(path)) {
        const id = decodeURIComponent(path.slice('/api/admin/levels/'.length, -'/refetch'.length));
        const level = store.getLevel(id);
        if (!level) return send(res, 404, { error: '关卡不存在' });
        const data = await refetchCandles(level);
        const next = { ...level, candles: data.candles };
        validateLevel(next);
        await store.pullLevelsBeforeWrite();
        store.upsertLevel(next);
        return send(res, 200, {
          ok: true,
          id: level.id,
          candles: data.candles.length,
          warmupNeed: data.warmupNeed,
          warmupActual: data.warmupActual,
          source: data.source
        });
      }

      if (req.method === 'DELETE' && path.startsWith('/api/admin/levels/') && !path.endsWith('/purge')) {
        const id = decodeURIComponent(path.slice('/api/admin/levels/'.length));
        await store.pullLevelsBeforeWrite();
        if (!store.getLevel(id)) return send(res, 404, { error: '关卡不存在' });
        if (store.activeLevels().length <= 1) return send(res, 400, { error: '至少保留 1 关' });
        // 软删除：进回收站，不真删 K 线，误删能一键找回
        store.deleteLevel(id);
        return send(res, 200, { ok: true, levels: store.activeLevels().length, trash: store.deletedLevels().length });
      }

      // 回收站：恢复关卡（接回可玩队列末尾）
      if (req.method === 'POST' && /^\/api\/admin\/levels\/[^/]+\/restore$/.test(path)) {
        const id = decodeURIComponent(path.slice('/api/admin/levels/'.length, -'/restore'.length));
        await store.pullLevelsBeforeWrite();
        if (!store.restoreLevel(id)) return send(res, 404, { error: '回收站里没有这一关' });
        return send(res, 200, { ok: true, levels: store.activeLevels().length, trash: store.deletedLevels().length });
      }

      // 回收站：彻底删除（不可恢复，二次确认在前端）
      if (req.method === 'DELETE' && /^\/api\/admin\/levels\/[^/]+\/purge$/.test(path)) {
        const id = decodeURIComponent(path.slice('/api/admin/levels/'.length, -'/purge'.length));
        await store.pullLevelsBeforeWrite();
        if (!store.purgeLevel(id)) return send(res, 404, { error: '回收站里没有这一关' });
        return send(res, 200, { ok: true, levels: store.activeLevels().length, trash: store.deletedLevels().length });
      }

      if (req.method === 'POST' && path === '/api/admin/config') {
        const body = await readBody(req);
        const patch = {};
        if (typeof body.announcement === 'string') patch.announcement = body.announcement.slice(0, 200);
        if (typeof body.boardNote === 'string') patch.boardNote = body.boardNote.slice(0, 120);
        if (typeof body.adUnitId === 'string') patch.adUnitId = body.adUnitId.slice(0, 64);
        if (typeof body.leaderboardEnabled === 'boolean') patch.leaderboardEnabled = body.leaderboardEnabled;
        if (typeof body.maintenance === 'boolean') patch.maintenance = body.maintenance;
        if (body.adItemDailyCap !== undefined) {
          const n = Math.floor(Number(body.adItemDailyCap));
          if (Number.isFinite(n) && n >= 0 && n <= 50) patch.adItemDailyCap = n;
        }
        if (typeof body.gameName === 'string' && body.gameName.trim()) patch.gameName = body.gameName.trim().slice(0, 16);
        return send(res, 200, { ok: true, config: store.updateConfig(patch) });
      }

      // 清历史成绩（只清对局与成绩，账号/配置/关卡不动），用于关卡大改后重置进度
      if (req.method === 'POST' && path === '/api/admin/reset-records') {
        const cleared = store.resetRecords();
        return send(res, 200, { ok: true, cleared });
      }

      // 发道具：给测试账号把提示/反悔/重演各补到指定数量（mode=add 则叠加）
      if (req.method === 'POST' && path === '/api/admin/items/grant') {
        const body = await readBody(req);
        const n = Math.max(0, Math.min(99999, Math.floor(Number(body.count) || 0)));
        const result = store.grantItems(body.target || '*', { hint: n, undo: n, replay: n }, body.mode === 'add' ? 'add' : 'set');
        return send(res, 200, { ok: true, ...result });
      }

      // 清空道具：把指定账号（或全员）的提示/反悔/重演都归 0
      if (req.method === 'POST' && path === '/api/admin/items/clear') {
        const body = await readBody(req);
        const result = store.clearItems(body.target || '*');
        return send(res, 200, { ok: true, ...result });
      }

      // 玩家检索：后台按 openid / 昵称找账号
      if (req.method === 'POST' && path === '/api/admin/users') {
        const body = await readBody(req);
        return send(res, 200, { ok: true, users: store.findUsers(body.q, body.limit) });
      }

      // 重置单个玩家关卡：清对局与成绩、资金回 10000，账号与道具保留
      if (req.method === 'POST' && path === '/api/admin/users/reset') {
        const body = await readBody(req);
        if (!body.openid) return send(res, 400, { error: '缺少 openid' });
        const cleared = store.resetPlayer(body.openid);
        if (!cleared) return send(res, 404, { error: '没有这个玩家' });
        return send(res, 200, { ok: true, cleared });
      }

      return send(res, 404, { error: 'admin api not found' });
    }

    if (req.method === 'GET' && (path === '/demo' || path === '/demo/')) {
      const html = fs.readFileSync(PUBLIC_DEMO);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }

    if (req.method === 'GET' && (path === '/admin' || path === '/admin/' || path === '/api/console' || path === '/api/console/')) {
      const html = fs.readFileSync(PUBLIC_ADMIN);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }

    // 本地预览：把客户端脚本按原路径暴露出来，方便用浏览器直接看真实渲染效果
    if (req.method === 'GET' && (path === '/preview' || path === '/preview/')) {
      const html = fs.readFileSync(PUBLIC_PREVIEW);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }

    if (req.method === 'GET' && /^\/(game|config|indicators)\.js$/.test(path)) {
      const file = GAME_DIR + '/' + path.slice(1);
      if (!fs.existsSync(file)) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(file));
    }

    // 预览用：小游戏 assets（背景图等）
    if (req.method === 'GET' && /^\/assets\//.test(path)) {
      const file = GAME_DIR + path;
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'not found' });
      const ext = path.split('.').pop().toLowerCase();
      const types = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', wav: 'audio/wav', mp3: 'audio/mpeg', json: 'application/json' };
      res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(file));
    }

    if (req.method === 'GET' && path === '/') {
      return send(res, 200, { service: '牛熊闯关 API', version: VERSION, health: '/api/health' });
    }

    return send(res, 404, { error: 'not found' });
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch(err => {
      const status = err.status || 500;
      console.error('[ERROR]', req.method, req.url, err.message);
      send(res, status, { error: err.message || 'server error' });
    });
  });

  server.store = store;
  return server;
}

module.exports = { createApp, VERSION };

