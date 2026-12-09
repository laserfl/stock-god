const fs = require('fs');
const path = require('path');
const tos = require('./tos');
const { sanitizeNickname } = require('./util');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw e;
  }
}

function writeJsonAtomic(file, obj) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function defaultItems() {
  return { hint: 1, undo: 1, replay: 1 };
}

function normalizeItems(items) {
  return {
    hint: Math.max(0, Math.floor(Number(items?.hint) || 0)),
    undo: Math.max(0, Math.floor(Number(items?.undo) || 0)),
    replay: Math.max(0, Math.floor(Number(items?.replay) || 0))
  };
}

function defaultDb() {
  return {
    users: {},
    runs: {},
    results: [],
    config: {
      gameName: '牛熊闯关',
      announcement: '',
      leaderboardEnabled: true,
      boardNote: '',
      maintenance: false,
      adUnitId: '',
      adItemDailyCap: 10,
      indicatorLib: {},
      updatedAt: new Date().toISOString()
    }
  };
}

function normalizeStepBars(level) {
  const legacyFrames = Math.max(1, Number(level.frames || 5));
  if (typeof level.stepBars === 'string') {
    level.stepBars = level.stepBars.split(/[,，\s]+/).filter(Boolean).map(Number);
  }
  if (!Array.isArray(level.stepBars) || !level.stepBars.length) {
    level.stepBars = new Array(legacyFrames).fill(1);
  }
  level.stepBars = level.stepBars.map(n => Math.max(1, Math.floor(Number(n) || 1)));
  level.frames = level.stepBars.length;
  if (!Array.isArray(level.indicators)) {
    level.indicators = ['MACD', 'KDJ', 'BOLL', 'RSI', 'EXPMA'];
  }
  level.indicators = level.indicators
    .map(s => String(s).toUpperCase())
    // 只清历史遗留的主图开关项；MA 现在是指标库里正式的均线指标，不能再剔
    .filter(s => !['VOL', 'K'].includes(s))
    .slice(0, 8);
  level.hints = Math.max(0, Math.floor(Number(level.hints === undefined ? 1 : level.hints) || 0));
  level.layout = level.layout === 'inside' ? 'inside' : 'legacy';
  return level;
}

class Store {
  constructor({ dataDir, levelsFile }) {
    this.dataDir = path.resolve(dataDir);
    this.dbFile = path.join(this.dataDir, 'db.json');
    this.levelsFile = path.resolve(levelsFile);
    this.db = null;
    this.levels = null;
  }

  init() {
    ensureDir(this.dataDir);
    const dbExists = fs.existsSync(this.dbFile);
    this.db = readJson(this.dbFile, defaultDb());
    this.db.users ||= {};
    this.db.runs ||= {};
    this.db.results ||= [];
    this.db.config = { ...defaultDb().config, ...(this.db.config || {}) };
    this.levels = readJson(this.levelsFile, null);
    if (!Array.isArray(this.levels) || !this.levels.length) {
      throw new Error(`关卡库为空或不存在: ${this.levelsFile}`);
    }
    // 数据守卫：对象存储已配置、但账号库没拉下来时，绝不能拿空库启动。
    // 否则一启动就会把空库（0 玩家、0 道具）推回去，把运营数据冲干净。
    // 首次部署确实没有远端账号库时，用 ALLOW_FRESH_DB=1 显式放行。
    if (!dbExists && tos.config() && process.env.ALLOW_FRESH_DB !== '1') {
      throw new Error('账号库 db.json 未从对象存储拉到，拒绝以空库启动（防止覆盖玩家与道具数据）');
    }
    this.levels.forEach(normalizeStepBars);
    this.saveDb();
    return this;
  }

  saveDb() {
    writeJsonAtomic(this.dbFile, this.db);
    tos.pushSoon(this.dbFile, 'db.json');
  }

  // 多实例部署时，别的实例改过关卡，本进程内存里还是旧的。
  // 玩家读关卡前按 TTL 做一次「抬头看一眼」，远端的 etag 变了就重新拉。
  async refreshLevels(force = false) {
    if (!tos.config()) return false;
    const now = Date.now();
    if (!force && now - (this.levelsCheckedAt || 0) < 15000) return false;
    this.levelsCheckedAt = now;
    const st = await tos.stat('levels.json');
    if (!st.ok) return false;
    if (st.etag && st.etag === this.levelsEtag) return false;
    const r = await tos.pullTo(this.levelsFile, 'levels.json');
    if (!r.ok) return false;
    const arr = readJson(this.levelsFile, null);
    if (!Array.isArray(arr) || !arr.length) return false;
    arr.forEach(normalizeStepBars);
    this.levels = arr;
    this.levelsEtag = st.etag || null;
    return true;
  }

  // 后台写之前先拉一次最新的，避免把另一个实例刚传的关卡覆盖掉。
  async pullLevelsBeforeWrite() {
    if (!tos.config()) return false;
    this.levelsCheckedAt = 0;
    return this.refreshLevels(true);
  }

  // 玩家可玩、运营可见的关卡：回收站里的不算
  activeLevels() {
    return this.levels.filter(l => !l.deleted);
  }

  // 「生效」是运营开关：逐关核对过的才下发到玩家端，没勾的不参与闯关。
  // 老关卡没有 active 字段，一律按未生效算。
  playableLevels() {
    return this.levels.filter(l => !l.deleted && l.active === true);
  }

  getPlayableLevel(id) {
    return this.levels.find(l => l.id === id && !l.deleted && l.active === true) || null;
  }

  // 只翻生效标志：不动内容，所以不留快照；上传走合并推送，连点不会把对象存储打爆
  setLevelsActive(ids, active) {
    const want = new Set((Array.isArray(ids) ? ids : []).map(String));
    let changed = 0;
    for (const l of this.levels) {
      if (!want.has(l.id) || l.deleted) continue;
      if ((l.active === true) !== !!active) {
        l.active = !!active;
        changed++;
      }
    }
    if (changed) {
      writeJsonAtomic(this.levelsFile, this.levels);
      tos.pushSoon(this.levelsFile, 'levels.json', 5000);
    }
    return changed;
  }

  getLevel(id) {
    return this.levels.find(l => l.id === id && !l.deleted) || null;
  }

  // 回收站里的关卡也要能按 id 拿到（恢复 / 彻底删除用）
  getAnyLevel(id) {
    return this.levels.find(l => l.id === id) || null;
  }

  deletedLevels() {
    return this.levels.filter(l => l.deleted);
  }

  publicLevel(l) {
    return {
      id: l.id,
      name: l.name,
      pattern: l.pattern,
      note: l.note,
      story: l.story || '',
      kStory: l.kStory || '',
      frames: l.frames,
      before: l.before,
      stepBars: l.stepBars,
      totalBars: l.stepBars.reduce((a, b) => a + b, 0),
      indicators: l.indicators,
      hints: l.hints,
      active: l.active === true
    };
  }

  // 后台每次改关卡前，先把改之前的整库留一份到对象存储 history/，
  // 万一误覆盖（部署/批量导入/手滑排序）还能翻回来。
  snapshotLevels() {
    if (!tos.config()) return;
    const tmp = path.join(this.dataDir, '.levels-snapshot.json');
    try { fs.writeFileSync(tmp, JSON.stringify(this.levels)); } catch (e) { return; }
    tos.snapshot(tmp, 'levels.json')
      .then(() => { try { fs.unlinkSync(tmp); } catch (e) { /* ignore */ } })
      .catch(() => {});
  }

  // 关卡顺序就是运营顺序：玩家端、解锁链、后台列表都按这个数组走
  // 回收站里的关卡不参与排序，永远沉在数组末尾，恢复时按原相对位置接回
  reorderLevels(ids) {
    const want = (Array.isArray(ids) ? ids : []).map(String);
    const active = this.levels.filter(l => !l.deleted);
    const trash = this.levels.filter(l => l.deleted);
    const map = new Map(active.map(l => [l.id, l]));
    const ordered = [];
    for (const id of want) {
      const lv = map.get(id);
      if (lv) { ordered.push(lv); map.delete(id); }
    }
    // 没传到的关卡按原顺序补在末尾，避免漏关
    for (const l of active) if (map.has(l.id)) ordered.push(l);
    if (ordered.length !== active.length) return false;
    this.snapshotLevels();
    this.levels = ordered.concat(trash);
    writeJsonAtomic(this.levelsFile, this.levels);
    tos.pushNow(this.levelsFile, 'levels.json').then(r => {
      if (!r.ok && r.reason !== 'disabled') console.error('[tos] push levels failed', r.reason);
    });
    return true;
  }

  upsertLevel(level) {
    normalizeStepBars(level);
    this.snapshotLevels();
    const idx = this.levels.findIndex(l => l.id === level.id);
    if (idx >= 0) this.levels[idx] = level;
    else this.levels.push(level);
    writeJsonAtomic(this.levelsFile, this.levels);
    tos.pushNow(this.levelsFile, 'levels.json').then(r => {
      if (!r.ok && r.reason !== 'disabled') console.error('[tos] push levels failed', r.reason);
    });
  }

  // 软删除：进回收站，随时能找回；真正清空走 purgeLevel
  // 批量写入（导入案例用）：一次落盘，别 500 关各写一遍
  upsertLevels(list) {
    this.snapshotLevels();
    for (const level of (Array.isArray(list) ? list : [])) {
      normalizeStepBars(level);
      const idx = this.levels.findIndex(l => l.id === level.id);
      if (idx >= 0) this.levels[idx] = level;
      else this.levels.push(level);
    }
    writeJsonAtomic(this.levelsFile, this.levels);
    tos.pushNow(this.levelsFile, 'levels.json').then(r => {
      if (!r.ok && r.reason !== 'disabled') console.error('[tos] push levels failed', r.reason);
    });
  }

  deleteLevel(id) {
    const lv = this.getLevel(id);
    if (!lv) return false;
    this.snapshotLevels();
    lv.deleted = true;
    lv.deletedAt = new Date().toISOString();
    writeJsonAtomic(this.levelsFile, this.levels);
    tos.pushNow(this.levelsFile, 'levels.json').then(r => {
      if (!r.ok && r.reason !== 'disabled') console.error('[tos] push levels failed', r.reason);
    });
    return true;
  }

  restoreLevel(id) {
    const lv = this.getAnyLevel(id);
    if (!lv || !lv.deleted) return false;
    this.snapshotLevels();
    delete lv.deleted;
    delete lv.deletedAt;
    // 恢复后放到可玩关卡的末尾，避免突然插进第 1 关打乱解锁链
    const rest = this.levels.filter(l => l !== lv);
    const trash = rest.filter(l => l.deleted);
    const active = rest.filter(l => !l.deleted);
    this.levels = active.concat([lv], trash);
    writeJsonAtomic(this.levelsFile, this.levels);
    tos.pushNow(this.levelsFile, 'levels.json').then(r => {
      if (!r.ok && r.reason !== 'disabled') console.error('[tos] push levels failed', r.reason);
    });
    return true;
  }

  purgeLevel(id) {
    const idx = this.levels.findIndex(l => l.id === id && l.deleted);
    if (idx < 0) return false;
    this.snapshotLevels();
    this.levels.splice(idx, 1);
    writeJsonAtomic(this.levelsFile, this.levels);
    tos.pushNow(this.levelsFile, 'levels.json').then(r => {
      if (!r.ok && r.reason !== 'disabled') console.error('[tos] push levels failed', r.reason);
    });
    return true;
  }

  // 管理员发放道具：可按 openid / 昵称 / 全员发。
  // mode='set'（默认）把每种道具补到 count；mode='add' 在现有数量上叠加。
  grantItems(sel, counts, mode) {
    const pick = String(sel || '').trim();
    const c = counts || {};
    const add = mode === 'add';
    const list = Object.values(this.db.users || {}).filter(u => {
      if (!pick || pick === '*') return true;
      return u.openid === pick || u.nickname === pick;
    });
    for (const u of list) {
      u.items = normalizeItems(u.items);
      const cur = u.items;
      const one = (k) => {
        const n = Math.max(0, Math.floor(Number(c[k]) || 0));
        return add ? cur[k] + n : Math.max(cur[k], n);
      };
      u.items = { hint: one('hint'), undo: one('undo'), replay: one('replay') };
    }
    if (list.length) this.saveDb();
    return { users: list.length, items: list.length ? normalizeItems(list[0].items) : null };
  }

  // 后台用户检索：openid / 昵称包含关键词即可，留空按最近活跃列出
  findUsers(q, limit) {
    const kw = String(q || '').trim().toLowerCase();
    const agg = new Map();
    for (const r of (this.db.results || [])) {
      const cur = agg.get(r.openid) || { plays: 0, stars: 0, best: 0, levels: new Set() };
      cur.plays += 1;
      cur.stars += Number(r.stars) || 0;
      cur.levels.add(r.levelId);
      const pct = Number(r.returnPct) || 0;
      if (pct > cur.best) cur.best = pct;
      agg.set(r.openid, cur);
    }
    const rows = [];
    for (const u of Object.values(this.db.users || {})) {
      const nick = String(u.nickname || '');
      const id = String(u.openid || '');
      if (kw && !id.toLowerCase().includes(kw) && !nick.toLowerCase().includes(kw)) continue;
      const a = agg.get(u.openid) || { plays: 0, stars: 0, best: 0, levels: new Set() };
      rows.push({
        openid: id,
        nickname: nick,
        avatar: u.avatar || '',
        items: this.itemsOf(u.openid),
        cash: this.cashOf(u.openid, false),
        plays: a.plays,
        stars: a.stars,
        levels: a.levels.size,
        bestReturn: Math.round(a.best * 100) / 100,
        createdAt: u.createdAt || '',
        lastSeen: u.lastSeen || ''
      });
    }
    rows.sort((x, y) => String(y.lastSeen).localeCompare(String(x.lastSeen)));
    return rows.slice(0, Math.max(1, Math.min(200, Number(limit) || 50)));
  }

  // 重置单个玩家的关卡进度：清掉他的对局与成绩，资金回到 10000，账号/道具/昵称都保留
  resetPlayer(openid) {
    const id = String(openid || '');
    const u = this.db.users[id];
    if (!u) return null;
    let runs = 0;
    for (const k of Object.keys(this.db.runs || {})) {
      const r = this.db.runs[k];
      if (r && r.openid === id) { delete this.db.runs[k]; runs += 1; }
    }
    const before = (this.db.results || []).length;
    this.db.results = (this.db.results || []).filter(r => r.openid !== id);
    u.cash = 10000;
    this.saveDb();
    return { openid: id, nickname: u.nickname || '', runs, results: before - this.db.results.length };
  }

  // 清空道具：把指定账号（或全员）的三种道具都归 0
  clearItems(sel) {
    const pick = String(sel || '').trim();
    const list = Object.values(this.db.users || {}).filter(u => {
      if (!pick || pick === '*') return true;
      return u.openid === pick || u.nickname === pick;
    });
    for (const u of list) u.items = { hint: 0, undo: 0, replay: 0 };
    if (list.length) this.saveDb();
    return { users: list.length };
  }

  setProfile(openid, profile) {
    const u = this.ensureUser(openid, this.db.users[openid]?.nickname || '玩家');
    const nick = sanitizeNickname(profile && profile.nickname);
    if (nick) u.nickname = nick;
    const av = String((profile && profile.avatar) || '');
    if (/^https:\/\//.test(av)) u.avatar = av.slice(0, 512);
    this.saveDb();
    return { nickname: u.nickname, avatar: u.avatar || '' };
  }

  user(openid) {
    return this.db.users[openid] || null;
  }

  ensureUser(openid, nickname) {
    let u = this.db.users[openid];
    if (!u) {
      u = {
        openid,
        nickname,
        items: defaultItems(),
        cash: 10000,
        createdAt: new Date().toISOString(),
        lastSeen: new Date().toISOString()
      };
      this.db.users[openid] = u;
      this.saveDb();
    } else {
      u.lastSeen = new Date().toISOString();
      if (!u.items) {
        u.items = defaultItems();
        this.saveDb();
      }
    }
    return u;
  }

  itemsOf(openid) {
    const u = this.db.users[openid];
    if (!u) return defaultItems();
    if (!u.items) u.items = defaultItems();
    return normalizeItems(u.items);
  }

  takeItem(openid, type) {
    const u = this.db.users[openid];
    if (!u || !u.items) return false;
    const key = String(type);
    if (!['hint', 'undo', 'replay'].includes(key)) return false;
    if (Number(u.items[key] || 0) <= 0) return false;
    u.items[key] = Number(u.items[key]) - 1;
    this.saveDb();
    return true;
  }

  // 看广告奖励道具：按「每人每天」限次，防止刷接口
  grantAdItem(openid, type, dailyCap = 10) {
    const u = this.ensureUser(openid, this.db.users[openid]?.nickname || '玩家');
    const key = String(type);
    if (!['hint', 'undo', 'replay'].includes(key)) return { ok: false, error: '道具有误' };
    const now = new Date(Date.now() + 8 * 3600 * 1000);
    const day = now.toISOString().slice(0, 10);
    if (u.adItemDay !== day) {
      u.adItemDay = day;
      u.adItemCount = 0;
    }
    if (Number(u.adItemCount || 0) >= dailyCap) {
      return { ok: false, error: '今天看广告领道具的次数已用完，明天再来', cap: true, items: this.itemsOf(openid) };
    }
    u.items = normalizeItems(u.items);
    u.items[key] += 1;
    u.adItemCount = Number(u.adItemCount || 0) + 1;
    this.saveDb();
    return { ok: true, items: this.itemsOf(openid), left: dailyCap - u.adItemCount };
  }

  claimSidebarReward(openid) {    const u = this.ensureUser(openid, this.db.users[openid]?.nickname || '玩家');
    const now = new Date(Date.now() + 8 * 3600 * 1000);
    const day = now.toISOString().slice(0, 10);
    if (u.sidebarRewardDay === day) {
      return { already: true, items: this.itemsOf(openid) };
    }
    u.items = normalizeItems(u.items);
    u.items.hint += 1;
    u.sidebarRewardDay = day;
    this.saveDb();
    return { already: false, items: this.itemsOf(openid), reward: { type: 'hint', amount: 1 } };
  }

  // 每个关卡「最新一次」的成绩（按 levelId），重玩只替换本关因数
  latestByLevel(openid) {
    const latest = {};
    for (const r of (this.db.results || [])) {
      if (r.openid !== openid) continue;
      const cur = latest[r.levelId];
      if (!cur || String(r.createdAt) > String(cur.createdAt)) latest[r.levelId] = r;
    }
    return latest;
  }

  // 本关开局本金 = 10000 依次吃「本关之前」各关最新收益率。
  // 关键：不含本关自己的历史成绩，否则重玩第一关会把上次赚的钱当成新本金滚进来。
  startCashFor(openid, levelId) {
    if (!this.db.users[openid]) return 10000;
    const latest = this.latestByLevel(openid);
    let cash = 10000;
    for (const l of (this.levels || [])) {
      if (l.id === levelId) break;
      const r = latest[l.id];
      if (!r) break; // 关卡顺序解锁，前面没打过的关不参与
      cash *= 1 + (Number(r.returnPct) || 0) / 100;
    }
    return Math.round(cash * 100) / 100;
  }

  // 账户累计资金：新号 10000；老号没有 cash 字段时用历史盈亏补一次并落库。
  cashOf(openid, persist) {
    const u = this.db.users[openid];
    if (!u) return 10000;
    // 按关卡顺序，用每关「最新一次」的收益率连续累乘：
    // 重演某一关只替换这一关的因数，不会把同一关的盈亏重复叠加，后面的关卡会自动跟着复利重算。
    const latest = this.latestByLevel(openid);
    let cash = 10000;
    for (const l of (this.levels || [])) {
      const r = latest[l.id];
      if (!r) break; // 关卡顺序解锁，遇到没打过的关就停
      cash *= 1 + (Number(r.returnPct) || 0) / 100;
    }
    cash = Math.round(cash * 100) / 100;
    if (Number(u.cash) !== cash) { u.cash = cash; if (persist !== false) this.saveDb(); }
    return cash;
  }

  resultsOf(openid) {
    return this.db.results.filter(r => r.openid === openid);
  }

  // 清历史成绩：只清对局和成绩，账号、配置、关卡都不动。
  // 关卡库重编号/大改之后，旧 levelId 会对到别的关上，不清就会看到"莫名其妙的已通关"。
  resetRecords() {
    const cleared = {
      runs: Object.keys(this.db.runs || {}).length,
      results: (this.db.results || []).length
    };
    this.db.runs = {};
    this.db.results = [];
    this.saveDb();
    return cleared;
  }

  bestOf(openid, levelId) {
    let best = null;
    for (const r of this.db.results) {
      if (r.openid !== openid || r.levelId !== levelId) continue;
      if (!best || r.returnPct > best.returnPct || (r.returnPct === best.returnPct && r.stars > best.stars)) best = r;
    }
    return best;
  }

  saveRun(run) {
    this.db.runs[run.id] = run;
    this.saveDb();
  }

  getRun(id) {
    return this.db.runs[id] || null;
  }

  finishRun(run, result) {
    run.status = 'finished';
    run.resultId = result.id;
    run.finishedAt = new Date().toISOString();
    this.db.results.push(result);
    // 只保留最近 2000 条已完成对局，防止本地 JSON 无限增长
    if (this.db.results.length > 2000) {
      this.db.results = this.db.results.slice(-2000);
    }
    this.saveDb();
  }

  updateConfig(patch) {
    this.db.config = { ...this.db.config, ...patch, updatedAt: new Date().toISOString() };
    this.saveDb();
    return this.db.config;
  }
}

module.exports = { Store, defaultDb, writeJsonAtomic, readJson, normalizeStepBars };
