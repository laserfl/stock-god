const m = require('D:/stock-god/server/src/market.js');
(async () => {
  for (const [c, s, e] of [['000001','1996-04-01','1996-05-27'], ['600519','2001-09-03','2001-10-31']]) {
    try {
      const r = await m.preview({ code: c, start: s, end: e, layout: 'inside', stepBars: '1,2,3,1,1' });
      console.log(c, 'windowBars=', r.windowBars, 'before=', r.before, 'play=', r.play.length);
    } catch (e) { console.log(c, 'ERR', e.message); }
  }
  // 空 stepBars 自动模式
  const a = await m.preview({ code: '000001', start: '1996-04-01', end: '1996-05-27', layout: 'inside' });
  console.log('auto: windowBars=', a.windowBars, 'before=', a.before, 'frames=', a.frames, 'sum=', a.stepBars.join('+'));
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
