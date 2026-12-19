import {strict as assert} from 'node:assert';
import {Chess} from 'chess.js';
import {game} from './games.js';
import {legalLines} from './pro.js';
import {safeResponse} from './server/assist.mjs';
const g=game('chess',8);
const move=({from,to,promotion})=>[from,to].map(i=>'abcdefgh'[i%8]+(8-Math.floor(i/8))).join('')+(promotion||"");
let seed=123456;
const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
let total=0;
for(let i=0;i<15;i++){
 const official=new Chess();
 let s=g.initial();
 for(let n=0;n<90&&!official.isGameOver();n++){
  const actual=g.moves(s);
  const expected=official.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||'')).sort();
  assert.deepEqual(actual.map(move).sort(),expected,official.fen());
  const m=actual[Math.floor(random()*actual.length)],notation=move(m);
  official.move({from:notation.slice(0,2),to:notation.slice(2,4),promotion:notation[4]});
  s=g.play(s,m);
  assert(s);assert.equal(g.fen(s).split(" ")[0],official.fen().split(" ")[0]);total++;
 }
}
console.log('chess.js move sets and board comparison',total);
const bad=[{from:52,to:36,pv:[{from:52,to:36},{from:51,to:35}]},{from:1,to:24},{from:52,to:36}];
const list=legalLines('chess',g.initial(),bad);
assert.equal(list.length,1);assert.equal(list[0].pv.length,1);
const facts={variations:["白方 · 落在 H9，先封住这里。","黑方 · 落在 J8，扩大空间。"]};
assert.equal(safeResponse("黑方建议 H9",facts).source,"verified");
assert.equal(safeResponse("可以试一下 X1 或 H8",facts).source,"verified");
assert.equal(safeResponse("白方落在 H9，可以先封住这里。",facts).source,"qwen");
console.log('PV and coach checks passed')
