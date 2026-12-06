const path=require('path');
const fs=require('fs');
const engine=require('D:/stock-god/server/src/engine.js');
const levels=JSON.parse(fs.readFileSync('D:/stock-god/server/data/levels.json','utf8'));
for(const l of levels){
  try{
    const s=engine.sliceLevel(l);
    console.log(l.id,'before='+s.before,'play='+s.play.length,'steps='+s.stepBars.join('+'),'offset='+s.offset);
  }catch(e){ console.log(l.id,'ERR',e.message); }
}
