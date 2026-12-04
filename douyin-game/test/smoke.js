/**
 * 本地冒烟测试：用假 tt + 真 HTTP 跑一遍原生小游戏流程。
 * 需要服务端 8091 且 MOCK_LOGIN=1。
 * 运行：node douyin-game/test/smoke.js
 */
const assert = require('assert');

function makeCtx() {
  const noop = () => {};
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'top', globalAlpha: 1,
    setTransform: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
    beginPath: noop, moveTo: noop, lineTo: noop, arcTo: noop, closePath: noop, fill: noop, stroke: noop,
    fillText: (text, x, y) => { ctx.lastText = { text: String(text), x, y }; },
    measureText: text => ({ width: String(text).length * 7 }),
    createLinearGradient: () => ({ addColorStop: noop })
  };
  return ctx;
}

global.GameGlobal = global;
global.tt = {
  createCanvas: () => ({ width: 0, height: 0, getContext: () => makeCtx() }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2 }),
  getStorageSync: () => '',
  setStorageSync: () => {},
  onTouchStart: fn => { global.__touch = fn; },
  login: ({ success }) => setTimeout(() => success({ code: 'smoke-code' }), 0),
  request: ({ url, method, data, header, success, fail }) => {
    fetch(url, {
      method,
      headers: header,
      body: method === 'GET' ? undefined : JSON.stringify(data || {})
    }).then(async r => {
      const text = await r.text();
      let body;
      try { body = JSON.parse(text); } catch (e) { body = {}; }
      success({ statusCode: r.status, data: body });
    }).catch(e => fail({ errMsg: e.message }));
  }
};

require('../game.js');
const game = global.__game;
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await wait(1200);
  assert(!game.error, 'boot error: ' + game.error);
  assert(game.state && game.state.runId, 'run not started');
  assert(game.state.visible.length === game.state.historyN + game.state.group.length, 'initial visible count wrong');
  assert(game.hit.buy && game.hit.skip, 'buy/skip buttons not drawn');

  for (let i = 0; i < game.state.totalFrames; i++) {
    const action = i === 0 ? 'buy' : (i === 1 ? 'sell' : 'skip');
    game.act(action);
    await wait(350);
    assert(!game.error, 'action error: ' + game.error);
  }
  assert(game.result, 'no result');
  assert(typeof game.result.returnPct === 'number', 'bad result');
  assert(game.result.stars >= 0 && game.result.stars <= 5, 'bad stars');
  assert(game.hit.again, 'again button missing');
  console.log('[PASS] douyin-game smoke', JSON.stringify({
    level: game.state.level.name,
    returnPct: game.result.returnPct,
    stars: game.result.stars,
    frames: game.state.totalFrames
  }));
  process.exit(0);
})().catch(e => {
  console.error('[FAIL]', e && e.stack || e);
  process.exit(1);
});
