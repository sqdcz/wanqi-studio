import {validate,analyze} from './service.mjs';
import assert from 'node:assert/strict';
for(const [kind,cols,rows,move,to] of [['go',9,9,'J9',8],['gomoku',15,15,'4,2',34],['chess',8,8,'e1f1',61],['xiangqi',9,10,'e0f0',86]]){
  const b=Array(cols*rows).fill(0);
  if(cols<10&&kind!=='go'){b[4]=-1;b[b.length-cols+4]=1}
  const fen=kind==='chess'?'4k3/8/8/8/8/8/8/4K3 w':'4k4/9/9/9/9/9/9/9/9/4K4 w';
  const data={kind,cols,rows,fen,s:{b,t:1},ms:500};
  const mock=`require('readline').createInterface({input:process.stdin}).on('line',l=>{
    if(l==='uci')console.log('uciok');if(l==='isready')console.log('readyok');
    if(l.startsWith('go '))console.log('bestmove ${move}');
    if(l.startsWith('START'))console.log('OK');if(l==='BEGIN')console.log('${move}');
    if(l.startsWith('{'))console.log(JSON.stringify({moveInfos:[{move:'${move}',visits:1,winrate:.5}]}))})`;
  const r=await analyze(validate(data),{file:process.execPath,args:['-e',mock]});
  assert.equal(r.lines[0].to,to);console.log(kind,'OK');
  if(kind==='chess')assert.throws(()=>validate({...data,fen:fen+'\nquit'}));
}
