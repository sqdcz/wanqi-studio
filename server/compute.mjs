import {Worker} from 'node:worker_threads';
import {validate} from './service.mjs';
import {types,game} from '../games.js';

const engines=['chess','xiangqi','gomoku','renju','go'];
function query(input){
  const {kind,b,t,fen='',history=[],ms}=input;
  if(!engines.includes(kind)||!Array.isArray(b))throw Error('kind');
  const cols=kind==='go'?Math.sqrt(b.length):types[kind][1];
  const rows=kind==='go'?cols:types[kind][2];
  if(ms>8000 || ms<50 || !Array.isArray(history) || history.length>4000 ||
     history.some(i=>!Number.isInteger(i)||i< -1||i>=b.length))throw Error('bounds');
  validate({kind:kind==='renju'?'gomoku':kind,cols,rows,s:{b,t},ms,fen});
  const g=game(kind,cols);
  const s={...g.initial(),b,t,key:""};
  if (kind==='chess'||kind==='xiangqi'){
    if(b.filter(Boolean).length>32)throw Error('pieces');
    if(kind==='xiangqi' && [1,-1].some(v=>{const i=b.indexOf(v);return i%9<3||i%9>5||(v===1?i<63:i>=27)}))throw Error('palace');
    const [, ,c,ep,half,full]=fen.split(' ');
    Object.assign(s,{key:t+'|'+b.join(','),castle:c==="-"?"":c||"",ep:!ep||ep==="-"?-1:ep.charCodeAt(0)-97+8*(8-Number(ep[1])),half:Number(half)||0,full:Number(full)||1});
  }
  if(g.end(s))throw Error('finished');
  return {kind,t,b,fen: g.fen?.(s)||'',ms,history:kind==='go'?history:[],komi:7.5};
}

// Bound memory and allow simultaneous matches. A busy queue returns a clear fallback response.
export function computePool(limit=2){
  const slots=Array.from({length:limit},()=>({}));
  const queue=[];
  let closed=false;
  function dispose(slot){
    clearTimeout(slot.idle);
    const w=slot.worker;
    slot.worker=null;slot.kind=null;
    if(w){w.removeAllListeners('message');w.terminate().catch(()=>{});}
  }
  function dispatch(){
    if(closed)return;
    while(queue.length){
      const job=queue[0];
      const slot=slots.find(s=>!s.job&&s.kind===job.data.kind)||slots.find(s=>!s.job&&!s.worker)||slots.find(s=>!s.job);
      if(!slot)return;
      queue.shift();
      if(job.signal.aborted){job.reject(Error('cancel'));continue}
      if(slot.kind!==job.data.kind)dispose(slot);
      clearTimeout(slot.idle);
      slot.job=job;
      function finish(error,lines){
        if(slot.job!==job)return;
        slot.job=null;
        clearTimeout(slot.deadline);
        job.signal.removeEventListener("abort",abort);
        if(error){dispose(slot);job.reject(error)}
        else{slot.idle=setTimeout(()=>dispose(slot),60000);slot.idle.unref();job.resolve(lines)}
        dispatch();
      }
      const abort=()=>finish(Error('cancel'));
      job.signal.addEventListener("abort",abort,{once:true});
      slot.finish=finish;
      slot.deadline=setTimeout(()=>finish(Error('timeout')),job.data.ms+16000);
      try{
        if(!slot.worker){
          slot.kind=job.data.kind;
          const w=slot.worker=new Worker(new URL('./thread.mjs',import.meta.url),{workerData:{kind:slot.kind},env:{},stdout:true,stderr:true,resourceLimits:{maxOldGenerationSizeMb:96}});
          w.stdout.resume();w.stderr.resume();
          w.on("error",()=>{if(slot.worker===w)slot.finish(Error('startup'))});
          w.on("exit",()=>{if(slot.worker===w){if(slot.job)slot.finish(Error('exit'));else dispose(slot)}});
          w.on('message',d=>{
            if(slot.worker!==w||!slot.job||d?.progress)return;
            if(!Array.isArray(d))slot.finish(Error('engine'));else slot.finish(null,d)
          });
        }
        slot.worker.postMessage(job.data);
      }catch{finish(Error('startup'))}
    }
  }
  return {
    async run(data,signal=new AbortController().signal){
      if(closed||queue.length>=6)throw Error('busy');
      let validated;
      try{validated=query(data)}catch{throw Error('invalid')}
      return new Promise((resolve,reject)=>{queue.push({data:validated,resolve,reject,signal});dispatch()})
    },
    close(){
      closed=true;
      for(const slot of slots){if(slot.job)slot.finish(Error('cancel'));dispose(slot)}
      for(const j of queue.splice(0))j.reject(Error('cancel'));
    }
  }
}
