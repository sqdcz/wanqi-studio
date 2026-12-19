import {stoneGame} from './stones.js';
const axes=[[1,0],[0,1],[1,1],[1,-1]];
function geometry(w,h,length){
 const at=(x,y)=> x<0||x>=w||y<0||y>=h?-1:y*w+x;
 const windows=[];
 const rays=Array.from({length:w*h},(_,i)=>axes.map(([dx,dy])=>{
 const ray=Array.from({length:11},(_,j)=>at(i%w+dx*(j-5),Math.floor(i/w)+dy*(j-5)));
 if(ray[4+length]!==-1)windows.push(ray.slice(5,5+length));return ray;
 }));return {windows,rays};
}
const renju=geometry(15,15,5);
// For a black stone already on the board, distinguish exact fives, overlines,
// and separate threats, including two different broken fours on one axis.
function run(b,r){let l=5,h=5;while(b[r[l-1]]===1)l--;while(b[r[h+1]]===1)h++;return h-l+1}
function status(b,to){let over=false;for(const ray of renju.rays[to]){const n=run(b,ray);if(n===5)return 5;if(n>5)over=true}return over?6:0}
function ban(b,to){
 const state=status(b,to);if(state)return state===6?'长连':'';
 const fours=new Set(), threes=new Map();
 for(const ray of renju.rays[to]){
 for(let start=1;start<=5;start++){
 if(b[ray[start-1]]===1||b[ray[start+5]]===1)continue;
 const window=ray.slice(start,start+5);
 if(window.every(i=>b[i]===1||b[i]===0)){
 const own=window.filter(i=>b[i]===1);
 if(own.length===4){fours.add(own.join(','));if(fours.size>1)return '四四'}
 }
 }
 for(let start=2;start<=5;start++){
 if(b[ray[start-1]]!==0||b[ray[start+4]]!==0||b[ray[start-2]]===1||b[ray[start+5]]===1)continue;
 const segment=ray.slice(start,start+4), own=segment.filter(i=>b[i]===1);
 const hole=segment.find(i=>b[i]===0);if(own.length!==3||hole==null)continue;
 const id=own.join(',');if(!threes.has(id))threes.set(id,[]);threes.get(id).push(hole);
 }
 }
 if(threes.size<2)return '';
 // A nominal three only counts if it has at least one *legal* extension
 // to an open four. Recursing adds one stone and cannot cycle.
 let real=0;for(const extensions of threes.values())for(const j of extensions){b[j]=1;const valid=!status(b,j)&&!ban(b,j);b[j]=0;if(valid){if(++real===2)return '三三';break}}
 return '';
}
function forbidden(s,to){if(s.t!==1||!Number.isInteger(to)||s.b[to]!==0)return '';const b=s.b.slice();b[to]=1;return ban(b,to)}
function renjuGame(){const base=stoneGame('gomoku',15);
 const play=(s,m)=>!m||forbidden(s,m.to)?null:base.play(s,m);
 const moves=s=>base.moves(s).filter(m=>!forbidden(s,m.to));
 const end=s=>{const res=base.end(s);if(res.startsWith('黑')){for(let i=0;i<225;i++)if(s.b[i]===1&&status(s.b,i)===5)return res;return '白方胜（黑方长连）'}return res};
 function analyze(s,ms){if(end(s))return [];const lines=[];for(const m of base.analyze(s,ms)){let pos=s;const pv=[];for(const step of m.pv?.length?m.pv:[m]){const next=play(pos,step);if(!next)break;pv.push(step);pos=next}if(pv.length)lines.push({...m,pv})}if(lines.length)return lines;
 return moves(s).sort((a,b)=>Math.abs(a.to-112)-Math.abs(b.to-112)).slice(0,3).map(m=>({...m,note:'避开禁手',score:0,pv:[m]}));}
 return {...base,play,moves,analyze,end,forbidden};}
function align(drop){const [w,h,n]=drop?[7,6,4]:[3,3,3];const size=w*h,{windows}=geometry(w,h,n),initial=()=>({b:Array(size).fill(0),t:1});
 const landing=(b,i)=>{for(let j=size-w+i;j>=0;j-=w)if(!b[j])return j;return -1};
 function winner(b){for(const seg of windows){const p=b[seg[0]];if(p&&seg.every(i=>b[i]===p))return p}return 0}
 const end=({b})=>{const win=winner(b);return win?(win===1?'黑方胜':'白方胜')+(drop?'（四子连线）':'（三子连线）'):b.includes(0)?'':'和棋'};
 const order=drop?[3,2,4,1,5,0,6]:[4,0,2,6,8,1,3,5,7];
 const candidate=b=>drop?order.map(x=>landing(b,x)).filter(i=>i>=0):order.filter(i=>!b[i]);
 const moves=s=>end(s)?[]:candidate(s.b).map(to=>({to}));
 function play(s,m){const to=m?.to;if(!Number.isInteger(to)||s.b[to]!==0||drop&&landing(s.b,to%w)!==to||end(s))return null;const b=s.b.slice();b[to]=s.t;return {b,t:-s.t}}
 function evaluate(b,t){let score=0;for(const line of windows){let us=0,them=0;for(const i of line){if(b[i]===t)us++;else if(b[i])them++}if(!them)score+=8**us;if(!us)score-=8**them}return score}
 function analyze(s,ms=200){if(end(s))return [];const b=s.b.slice(),left=b.filter(i=>!i).length,start=performance.now(),limit=Math.max(12,ms),win=1000000,timeout=Symbol();let count=0,result=[];
 function explore(t,d,a,beta,ply){if(drop&&++count%128===0&&performance.now()-start>=limit)throw timeout;
 if(winner(b))return {score:-win+ply,pv:[]};if(ply===left)return {score:0,pv:[]};if(!d)return {score:evaluate(b,t),pv:[]};let best={score:-Infinity,pv:[]};for(const i of candidate(b)){b[i]=t;const child=explore(-t,d-1,-beta,-a,ply+1);b[i]=0;const score=-child.score;if(score>best.score)best={score,pv:[{to:i},...child.pv]};a=Math.max(a,score);if(a>=beta)break}return best}
 for(let d=drop?1:left;d<=left;d++)try{result=candidate(b).map(to=>{b[to]=s.t;const line=explore(-s.t,d-1,-Infinity,Infinity,1);b[to]=0;const score=-line.score;const note=score>=win-size?(score===win-1?'立即获胜':`${win-score} 手内可胜`):score<=-win+size?'对方有必胜路线':d===left?'最优应对为和棋':`深度 ${d}`;return {to,score,note,pv:[{to},...line.pv]}}).sort((x,y)=>y.score-x.score).slice(0,3);if(Math.abs(result[0].score)>=win-size)break}catch(e){if(e===timeout)break;throw e}return result}
 const normalize=(s,m)=>{const p=m?.to;if(!Number.isInteger(p)||p<0||p>=size)return null;const to=drop?landing(s.b,p%w):p;return to<0?null:{to}};
 return {initial,play,moves,end,analyze,normalize}}
export function variant(k){return k==='renju'?renjuGame():align(k==='connect4')}
