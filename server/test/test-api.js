const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createApp } = require('../src/app');

const ROOT = path.resolve(__dirname, '..');
const TMP = path.join(__dirname, '.tmp-' + process.pid);

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'data', 'levels.json'), path.join(TMP, 'levels.json'));

let server;
let base;

async function req(method, pathname, body, token) {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function login(code) {
  const r = await req('POST', '/api/login', { code });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(r.json.token);
  return r.json.token;
}

async function main() {
  server = createApp({
    dataDir: TMP,
    levelsFile: path.join(TMP, 'levels.json'),
    secret: 'test-secret',
    mockLogin: true,
    adminPassword: 'test-admin'
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  // health
  const health = await req('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.levels, 5);
  assert.equal(health.json.mode, 'mock');

  // login
  const tokenA = await login('demo-a');
  const tokenB = await login('demo-b');
  assert.notEqual(tokenA, tokenB);

  // levels
  const levels = await req('GET', '/api/levels', undefined, tokenA);
  assert.equal(levels.status, 200);
  assert.equal(levels.json.levels.length, 5);
  assert.equal(levels.json.levels[0].id, 'L001');
  assert.ok(!('source' in levels.json.levels[0]), '玩家端不能看到 source/code');

  // start
  const start = await req('POST', '/api/run/start', { levelId: 'L001' }, tokenA);
  assert.equal(start.status, 200, JSON.stringify(start.json));
  assert.equal(start.json.frame, 1);
  assert.equal(start.json.totalFrames, 5);
  assert.equal(start.json.history.length, 20);
  assert.ok(start.json.candle && start.json.candle.date);
  assert.ok(!('play' in start.json), '开局不能下发全部未来 K 线');
  const runId = start.json.runId;

  // wrong frame
  const badFrame = await req('POST', '/api/run/step', { runId, frame: 2, action: 'skip' }, tokenA);
  assert.equal(badFrame.status, 409);

  // sell while flat
  const sellFlat = await req('POST', '/api/run/step', { runId, frame: 1, action: 'sell' }, tokenA);
  assert.equal(sellFlat.status, 409);
  assert.equal(sellFlat.json.code, 'NO_POSITION');

  // buy at frame 1, then skip to end
  const buy = await req('POST', '/api/run/step', { runId, frame: 1, action: 'buy' }, tokenA);
  assert.equal(buy.status, 200, JSON.stringify(buy.json));
  assert.equal(buy.json.done, false);
  assert.equal(buy.json.frame, 2);
  assert.ok(buy.json.portfolio.shares > 0);

  // cannot buy twice
  const buyTwice = await req('POST', '/api/run/step', { runId, frame: 2, action: 'buy' }, tokenA);
  assert.equal(buyTwice.status, 409);
  assert.equal(buyTwice.json.code, 'ALREADY_HOLDING');

  let last;
  for (let frame = 2; frame <= 5; frame++) {
    last = await req('POST', '/api/run/step', { runId, frame, action: 'skip' }, tokenA);
    assert.equal(last.status, 200, JSON.stringify(last.json));
    if (!last.json.done) assert.equal(last.json.frame, frame + 1);
  }
  assert.equal(last.json.done, true);
  assert.ok(last.json.result);
  assert.equal(last.json.result.levelId, 'L001');
  assert.equal(last.json.result.steps.length, 5); // buy + 4 skips
  assert.ok(last.json.result.forcedClose, '持仓到结束应强制收盘');
  assert.ok(last.json.result.stars >= 0 && last.json.result.stars <= 5);
  assert.equal(last.json.result.play.length, 5);

  // idempotent after finish
  const repeat = await req('POST', '/api/run/step', { runId, frame: 5, action: 'skip' }, tokenA);
  assert.equal(repeat.status, 200);
  assert.equal(repeat.json.result.resultId, last.json.result.resultId);

  // cross-user access
  const cross = await req('POST', '/api/run/step', { runId, frame: 5, action: 'skip' }, tokenB);
  assert.equal(cross.status, 404);

  // me
  const me = await req('GET', '/api/me', undefined, tokenA);
  assert.equal(me.status, 200);
  assert.equal(me.json.stats.totalStars, last.json.result.stars);
  assert.equal(me.json.stats.playedLevels, 1);

  // 侧边栏复访奖励：每日一次，领取后提示道具 +1
  const sb1 = await req('POST', '/api/sidebar/reward', {}, tokenA);
  assert.equal(sb1.status, 200, JSON.stringify(sb1.json));
  assert.equal(sb1.json.already, false);
  assert.equal(sb1.json.reward.type, 'hint');
  const hintAfter = sb1.json.items.hint;
  const sb2 = await req('POST', '/api/sidebar/reward', {}, tokenA);
  assert.equal(sb2.status, 200);
  assert.equal(sb2.json.already, true);
  assert.equal(sb2.json.items.hint, hintAfter);

  // second user full skip (0 stars, 0% return)
  const startB = await req('POST', '/api/run/start', { levelId: 'L001' }, tokenB);
  assert.equal(startB.status, 200);
  let resB;
  for (let frame = 1; frame <= 5; frame++) {
    resB = await req('POST', '/api/run/step', { runId: startB.json.runId, frame, action: 'skip' }, tokenB);
    assert.equal(resB.status, 200);
  }
  assert.equal(resB.json.result.stars, 0);
  assert.equal(resB.json.result.returnPct, 0);

  // rank
  const rank = await req('GET', '/api/rank', undefined, tokenA);
  assert.equal(rank.status, 200);
  assert.equal(rank.json.week, health.json.week);
  assert.ok(rank.json.returns.length >= 1);
  assert.ok(rank.json.stars.length >= 1);

  // admin
  const badAdmin = await req('POST', '/api/admin/login', { password: 'nope' });
  assert.equal(badAdmin.status, 401);
  const admin = await req('POST', '/api/admin/login', { password: 'test-admin' });
  assert.equal(admin.status, 200);
  const adminToken = admin.json.token;

  const overview = await req('GET', '/api/admin/overview', undefined, adminToken);
  assert.equal(overview.status, 200);
  assert.equal(overview.json.levels, 5);
  assert.ok(overview.json.results >= 2);

  const levelsAdmin = await req('GET', '/api/admin/levels', undefined, adminToken);
  assert.equal(levelsAdmin.status, 200);
  assert.ok('source' in levelsAdmin.json.levels[0], '管理端应看到 source');

  const cfg = await req('POST', '/api/admin/config', { announcement: '测试公告', maintenance: false }, adminToken);
  assert.equal(cfg.status, 200);
  const pub = await req('GET', '/api/config');
  assert.equal(pub.json.announcement, '测试公告');

  // admin invalid level
  const badLevel = await req('POST', '/api/admin/levels', { level: { id: 'X1', name: 'bad', candles: [] } }, adminToken);
  assert.equal(badLevel.status, 400);

  server.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('[PASS] stock-god API tests');
}

main().catch(err => {
  console.error(err);
  if (server) server.close();
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
