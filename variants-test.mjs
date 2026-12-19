import assert from 'node:assert/strict';
import { game } from './games.js';
import { chromium } from 'playwright-core';
import {createServer} from 'vite';
const ttt=game('ttt'), four=game('connect4'),renju=game('renju');
for (const g of [ttt,four,renju]){
 const start=g.initial(), legal=g.moves(start);
 assert.equal(legal.length,g===ttt?9:g===four?7:225);
 for(const r of g.analyze(start,100)){let s=start;for(const step of r.pv){s=g.play(s,step);assert.ok(s)}}
}
const sequence=(g,list)=>list.reduce((s,to)=>{const next=g.play(s,{to});assert.ok(next);return next},g.initial());
assert.ok(ttt.end(sequence(ttt,[0,1,4,2,8])).startsWith('黑方胜'));
assert.equal(ttt.analyze(sequence(ttt,[0,1,4,2]),50)[0].to,8);
assert.equal(ttt.analyze(sequence(ttt,[0,4,1]),50)[0].to,2);
assert.equal(ttt.analyze(ttt.initial(),50)[0].score===0,true);
assert.equal(four.play(four.initial(),{to:0}),null);
assert.deepEqual(four.normalize(four.initial(),{to:0}),{to:35});
assert.equal(four.moves(sequence(four,[35,28,21,14,7,0])).length,6);
assert.ok(four.end(sequence(four,[35,36,28,29,21,22,14])).startsWith('黑方胜'));
assert.ok(four.end(sequence(four,[35,28,36,29,37,30,38])).startsWith('黑方胜'));
assert.equal(four.analyze(sequence(four,[35,28,36,29,37,30]),100)[0].to,38);
assert.equal(four.analyze(sequence(four,[35,36,28,37,21]),100)[0].to,14);
const pos=(black,white=[],t=1)=>{const s=renju.initial();s.t=t;for(const i of black)s.b[112+i]=1;for(const i of white)s.b[112+i]=-1;return s};
for(const [black,expected,white=[]] of [
 [[-1,1,-15,15],'三三'],[[-1,2,-15,30],'三三'],[[-1,1,-15,15],'',[-2]],
 [[-3,-2,-1,15,30,45],'四四'],[[-3,-2,-1],''],[[-3,-2,-1,1,2],'长连'],
 [[-4,-3,-2,-1,15,30,-15,-30,-45],''],[[-4,-3,-2,2,3,4],'四四'],
 [[-1,1,-15,15,-2+15,-2+30,-2+45,-2+60,-2-15,2+15,2+30,2+45,2+60,2-15],'']
]){
 const s=pos(black,white);assert.equal(renju.forbidden(s,112),expected,black.join(','));
 assert.equal(!!renju.play(s,{to:112}),!expected);
 assert.equal(renju.moves(s).some(m=>m.to===112),!expected);
}
assert.ok(renju.end(renju.play(pos([],[-3,-2,-1,1,2],-1),{to:112})).startsWith('白方胜'));
console.log('三棋种胜负、重力、战术、长连、四四、三三及假三样例通过');
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
const browser=await chromium.launch({channel:'msedge'});
try{
 const page=await browser.newPage();page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
 await page.goto(server.resolvedUrls.local[0]+'index.html');
 const lines=await page.evaluate(async positions=>{const {proAnalyze,cancelPro}=await import('/pro.js');const {game}=await import('/games.js');const g=game('renju');const out=[];
 for(const s of positions){const a=await proAnalyze('renju',s,'',350);out.push(a.map(m=>[m.to,m.note,!!g.play(s,m)]))}
 cancelPro();return out;
 },[renju.initial(),pos([0],[],-1),pos([-1,1,-15,15],[-5,5,-75,75]),pos([-4,-3,-2,-1],[-6,15,30,60])]);
 console.log('Rapfi 连珠',lines);for(const [i,a] of lines.entries()){assert.ok(a.every(m=>m[2]));if(i!==2)assert.ok(a[0]?.[2]);else if(!a.length){const s=pos([-1,1,-15,15],[-5,5,-75,75]);const [m]=renju.analyze(s,100);assert.ok(renju.play(s,m))}}assert.ok([107,112].includes(lines.at(-1)[0][0]));
}finally{await browser.close();await server.close()}
