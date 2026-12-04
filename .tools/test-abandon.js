const B = 'http://127.0.0.1:8091';
async function main() {
  const login = await (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'mock_ABND' }) })).json();
  const tk = login.token;
  const H = { 'content-type': 'application/json', Authorization: 'Bearer ' + tk };
  const lv = await (await fetch(B + '/api/levels', { headers: H })).json();
  const l1 = lv.levels[0];
  console.log('level1 plays=', l1.plays, 'firstReturn=', l1.firstReturn);
  const st = await (await fetch(B + '/api/run/start', { method: 'POST', headers: H, body: JSON.stringify({ levelId: l1.id }) })).json();
  console.log('start frame', st.frame, 'startCash', st.portfolio.startCash);
  // 还没操作就退出：应被拒绝
  const no = await fetch(B + '/api/run/abandon', { method: 'POST', headers: H, body: JSON.stringify({ runId: st.runId }) });
  console.log('abandon-before-action status', no.status, await no.text());
  const s1 = await (await fetch(B + '/api/run/step', { method: 'POST', headers: H, body: JSON.stringify({ runId: st.runId, frame: 1, action: 'buy' }) })).json();
  console.log('after buy frame', s1.frame, 'equity', s1.portfolio && s1.portfolio.equity, 'shares', s1.portfolio && s1.portfolio.shares);
  const ab = await (await fetch(B + '/api/run/abandon', { method: 'POST', headers: H, body: JSON.stringify({ runId: st.runId }) })).json();
  console.log('abandon result', JSON.stringify({ early: ab.earlyExit, played: ab.playedBars, ret: ab.result && ab.result.returnPct, eq: ab.result && ab.result.equity, stars: ab.result && ab.result.stars, forced: ab.result && ab.result.forcedClose }));
  const lv2 = await (await fetch(B + '/api/levels', { headers: H })).json();
  const l1b = lv2.levels[0];
  console.log('after abandon plays=', l1b.plays, 'firstReturn=', l1b.firstReturn, 'lastReturn=', l1b.lastReturn, 'cash=', lv2.summary.cash);
  // 重复调用应当幂等
  const ab2 = await (await fetch(B + '/api/run/abandon', { method: 'POST', headers: H, body: JSON.stringify({ runId: st.runId }) })).json();
  console.log('second abandon ret', ab2.result && ab2.result.returnPct, 'results count same?', ab2.resultId === ab.resultId);
}
main().catch(e => { console.error(e); process.exit(1); });
