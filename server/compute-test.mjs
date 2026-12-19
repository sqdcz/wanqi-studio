import {strict as assert} from "node:assert";
import {computePool} from './compute.mjs';
import {game,types} from '../games.js';
const pool=computePool();
try{
 for(const [kind,n] of [['gomoku',15],['renju',15],['chess',8],['xiangqi',9],['go',9],['go',19]]){
  const g=game(kind,n);let s=g.initial(),history=[];
  for(let i=0;i<2;i++){
   const req={kind,b:s.b,t:s.t,ms:450,history,fen:g.fen?.(s)||''};
   const lines=await pool.run(req);
   assert.ok(lines.length,kind+' missing reply');
   const move=lines.find(m=>g.play(s,m));
   assert.ok(move,kind+' illegal');
   s=g.play(s,move);history.push(move.to);
   console.log(kind,n,move.to,move.note);
  }
 }
 await assert.rejects(pool.run({kind:'go',b:[],t:1,ms:250}));
 await assert.rejects(pool.run({kind:'gomoku',b:Array(225).fill(0),t:1,ms:40000}));
 console.log('All hosted engines OK')
}finally{pool.close()}
