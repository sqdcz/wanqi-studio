import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {dirname,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';

const names={go:'KataGo',chess:'Stockfish',xiangqi:'Pikafish',gomoku:'Rapfi'};
const abc='ABCDEFGHJKLMNOPQRST';
function check(ok){if(!ok)throw new Error('invalid')}
export function validate({kind,cols,rows,s,fen,ms}){
  check(typeof kind==='string'&&Object.hasOwn(names,kind));
  const chess=kind==='chess', xi=kind==='xiangqi';
  check(chess?cols===8&&rows===8:xi?cols===9&&rows===10:rows===cols&&(kind==='go'?[9,13,19]:[15,19,20]).includes(cols));
  check(Number.isInteger(ms)&&ms>0&&ms<=60000&&[1,-1].includes(s.t));
  check(Array.isArray(s.b)&&s.b.length===cols*rows&&s.b.every(v=>Number.isInteger(v)&&Math.abs(v)<=(chess||xi?7:1)));
  if(chess||xi){
    check(typeof fen==='string'&&fen.length<180&&!/[^a-zA-Z0-9 /-]/.test(fen));
    if(fen.split(' ').length===2)fen+=' - - 0 1';
    const [board,side,castle,ep,h,f]=fen.split(' ');
    check(fen.split(' ').length===6&&side===(s.t===1?'w':'b')&&/^\d{1,5}$/.test(h)&&/^[1-9]\d{0,4}$/.test(f));
    check((castle==='-'||chess&&/^(?=.)K?Q?k?q?$/.test(castle))&&(ep==='-'||chess&&/^[a-h][36]$/.test(ep)));
    const ranks=board.split('/');check(ranks.length===rows);
    const pieces=ranks.flatMap(row=>{
      const cells=[...row].flatMap(c=>{
        if(/[1-9]/.test(c))return Array(+c).fill(0);
        const v=(chess?' kqbnrp':' kabnrpc').indexOf(c.toLowerCase());check(v>0);
        return c===c.toLowerCase()?-v:v;
      });check(cells.length===cols);return cells;
    });
    check(pieces.every((p,i)=>p===s.b[i])&&[1,-1].every(t=>pieces.filter(p=>p===t).length===1));
  }
  return {kind,cols,rows,s,fen,ms};
}

export function analyze({kind,cols:n,rows,s,fen,ms},engine,signal){
  return new Promise((resolve,reject)=>{
    check(isAbsolute(engine.file));
    const child=spawn(engine.file,engine.args||[],{cwd:engine.cwd||dirname(engine.file),windowsHide:true,shell:false,stdio:['pipe','pipe','ignore']});
    let finished=false,last,timer,bytes=0;
    const fail=()=>finish(null);
    const deadline=setTimeout(fail,30000+ms);
    function finish(lines){
      if(finished)return;
      finished=true;clearTimeout(deadline);clearTimeout(timer);signal?.removeEventListener('abort',fail);
      child.kill('SIGKILL');
      if(lines)resolve({name:names[kind],lines});else reject(new Error('引擎异常'));
    }
    child.on('error',fail).on('close',fail);child.stdin.on('error',fail);
    child.stdout.on('data',chunk=>{if((bytes+=chunk.length)>8388608)fail()});
    signal?.addEventListener('abort',fail,{once:true});if(signal?.aborted)return fail();
    const send=text=>child.stdin.write(text+'\n');
    const uci=m=>{
      check(/^[a-i]\d[a-i]\d[qrbn]?$/.test(m));
      const idx=i=>{const x=m.charCodeAt(i)-97,y=rows-Number(m[i+1])-(kind==='chess'?0:1);check(x<n&&y>=0&&y<rows);return y*n+x};
      return {from:idx(0),to:idx(2)};
    };
    const stone=m=>{
      if(m==='pass')return {to:-1};
      const x=abc.indexOf(m[0]),y=n-Number(m.slice(1));check(x>=0&&x<n&&y>=0&&y<n);return {to:y*n+x};
    };
    function handle(line){
      if(kind==='go'){
        if(!line.startsWith('{'))return;
        const r=JSON.parse(line);check(!r.error);if(!r.moveInfos)return;
        last=r.moveInfos.slice(0,3).map(m=>({...stone(m.move),note:`${m.visits} 次访问`,score:`${(100*m.winrate).toFixed(1)}%`,pv:(m.pv||[m.move]).map(stone)}));
        if(!r.isDuringSearch)return finish(last);
        timer??=setTimeout(()=>finish(last),Math.max(0,ms-250));
      }else if(kind==='gomoku'){
        if(line==='OK'){
          const board=s.b.flatMap((v,i)=>v?[`${i%n},${Math.floor(i/n)},${v===s.t?1:2}`]:[]);
          send(`INFO rule 0\nINFO timeout_turn ${ms}\nINFO time_left ${ms}`);
          send(board.length?`BOARD\n${board.join('\n')}\nDONE`:'BEGIN');
        }else if(/^\d+,\d+$/.test(line)){
          const [x,y]=line.split(',').map(Number),to=y*n+x;check(x<n&&y<n&&!s.b[to]);
          finish([{to,note:'自由规则',score:'',pv:[{to}]}]);
        }else if(/^(ERROR|UNKNOWN)/.test(line))fail();
      }else if(line==='uciok'){
        for(const [k,v] of Object.entries(engine.options||{}))send(`setoption name ${k} value ${v}`);
        send('isready');
      }else if(line==='readyok')send(`position fen ${fen}\ngo movetime ${ms}`);
      else if(line.startsWith('info depth ')&&line.includes(' pv ')){
        const pv=line.split(' pv ')[1].split(/\s+/).map(uci);
        last={...pv[0],note:`深度 ${line.split(' ')[2]}`,score:line.match(/ score ((?:cp|mate) -?\d+)/)?.[1]||'',pv};
      }else if(line.startsWith('bestmove ')){
        const token=line.split(' ')[1];if(['0000','(none)'].includes(token))return finish([]);
        const best=uci(token);
        if(last?.from!==best.from||last.to!==best.to)last={...best,note:'推荐',score:'',pv:[best]};
        if(token.length===5)last.note+=' 升变 '+token[4];finish([last]);
      }
    }
    createInterface({input:child.stdout}).on('line',line=>{if(!finished)try{handle(line.trim())}catch{fail()}});
    if(kind==='go')send(JSON.stringify({id:'wanqi',rules:'chinese',komi:7.5,boardXSize:n,boardYSize:n,moves:[],initialPlayer:s.t===1?'B':'W',
      initialStones:s.b.flatMap((v,i)=>v?[[v===1?'B':'W',abc[i%n]+(n-Math.floor(i/n))]]:[]),reportDuringSearchEvery:Math.min(ms/1000,.25),maxVisits:engine.maxVisits||10000}));
    else send(kind==='gomoku'?`START ${n}`:'uci');
  });
}

export function service(config){
  let busy=false;
  return createServer(async(req,res)=>{
    const reply=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
    const origin=req.headers.origin;
    if(req.url!=='/analyze')return reply(404,{});
    if(origin){
      if(origin==='null'||!config.origins.includes(origin))return reply(403,{error:'来源未授权'});
      res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
    }
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','POST');return reply(204,{});
    }
    if(req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json')return reply(400,{error:'需要 POST JSON'});
    let data;
    try{
      let body='';req.setEncoding('utf8');
      for await(const part of req){body+=part;if(body.length>65536)return reply(413,{error:'请求过大'})}
      const raw=JSON.parse(body);check(Object.keys(raw).every(k=>['kind','cols','rows','s','ms','history','fen'].includes(k)));
      data=validate(raw);
    }catch{return reply(400,{error:'请检查棋盘、行棋方、时长和 FEN'})}
    if(!config.engines[data.kind])return reply(503,{error:'未配置该引擎'});
    if(busy)return reply(429,{error:'计算中，请稍后再试'});
    busy=true;const controller=new AbortController();res.on('close',()=>controller.abort());
    try{reply(200,await analyze(data,config.engines[data.kind],controller.signal))}
    catch{reply(502,{error:'计算失败或超时，请检查模型、路径及引擎配置'})}finally{busy=false}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const config=JSON.parse(readFileSync(new URL('./config.json',import.meta.url),'utf8'));
  const port=config.port||8787;
  service(config).listen(port,'127.0.0.1',()=>console.log(`http://127.0.0.1:${port}/analyze`));
}
