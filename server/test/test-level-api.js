const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createApp } = require('../src/app');

const ROOT = path.resolve(__dirname, '..');
const TMP = path.join(__dirname, '.tmp-steps-' + process.pid);
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
const baseLevel = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels.json'), 'utf8'))[0];
const levels = [{
  ...baseLevel,
  id: 'L900',
  name: '多根步组',
  stepBars: [2, 1, 1, 1],
  frames: 4,
  indicators: ['MACD', 'KDJ']
}];
fs.writeFileSync(path.join(TMP, 'levels.json'), JSON.stringify(levels, null, 2));

let server;
let base;

async function req(method, pathname, body, token) {
  const res = await fetch(base + pathname, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

(async () => {
  server = createApp({ dataDir: TMP, levelsFile: path.join(TMP, 'levels.json'), secret: 't', mockLogin: true, adminPassword: 'a' });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;

  const admin = await req('POST', '/api/admin/login', { password: 'a' });
  const adminToken = admin.json.token;
  const save = await req('POST', '/api/admin/levels', { level: levels[0] }, adminToken);
  assert.equal(save.status, 200, JSON.stringify(save.json));

  const user = await req('POST', '/api/login', { code: 'u' });
  const token = user.json.token;
  const start = await req('POST', '/api/run/start', { levelId: 'L900' }, token);
  assert.equal(start.status, 200, JSON.stringify(start.json));
  assert.equal(start.json.totalFrames, 4);
  assert.equal(start.json.group.length, 2);
  assert.equal(start.json.hints, 1);
  const runId = start.json.runId;

  const hint = await req('POST', '/api/run/hint', { runId, indicator: 'MACD' }, token);
  assert.equal(hint.status, 200, JSON.stringify(hint.json));
  assert.equal(hint.json.hints, 0);
  assert.equal(hint.json.source, 'free');
  assert.ok(hint.json.unlocked.includes('MACD'));
  const hintAgain = await req('POST', '/api/run/hint', { runId, indicator: 'MACD' }, token);
  assert.equal(hintAgain.json.hints, 0);
  assert.equal(hintAgain.json.free, true);
  const hintItem = await req('POST', '/api/run/hint', { runId, indicator: 'KDJ' }, token);
  assert.equal(hintItem.status, 200, JSON.stringify(hintItem.json));
  assert.equal(hintItem.json.source, 'item');
  assert.equal(hintItem.json.items.hint, 0);

  const buy = await req('POST', '/api/run/step', { runId, frame: 1, action: 'buy' }, token);
  assert.equal(buy.json.frame, 2);
  assert.equal(buy.json.group.length, 1);

  const undo = await req('POST', '/api/run/undo', { runId }, token);
  assert.equal(undo.status, 200, JSON.stringify(undo.json));
  assert.equal(undo.json.frame, 1);
  assert.equal(undo.json.group.length, 2);
  assert.equal(undo.json.portfolio.shares, 0);
  assert.equal(undo.json.items.undo, 0);
  const replay = await req('POST', '/api/run/item', { runId, item: 'replay' }, token);
  assert.equal(replay.status, 200, JSON.stringify(replay.json));
  assert.equal(replay.json.items.replay, 0);
  const buyAgain = await req('POST', '/api/run/step', { runId, frame: 1, action: 'buy' }, token);
  assert.equal(buyAgain.json.frame, 2);

  const skip = await req('POST', '/api/run/step', { runId, frame: 2, action: 'skip' }, token);
  assert.equal(skip.json.frame, 3);
  assert.equal(skip.json.group.length, 1);
  const sell = await req('POST', '/api/run/step', { runId, frame: 3, action: 'sell' }, token);
  assert.equal(sell.json.frame, 4);
  assert.equal(sell.json.group.length, 1);
  const last = await req('POST', '/api/run/step', { runId, frame: 4, action: 'skip' }, token);
  assert.equal(last.json.done, true);
  assert.equal(last.json.result.steps.length, 4);
  assert.equal(last.json.result.steps[0].bars, 2);

  server.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('[PASS] stock-god variable step API test');
})().catch(err => {
  console.error(err);
  if (server) server.close();
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
