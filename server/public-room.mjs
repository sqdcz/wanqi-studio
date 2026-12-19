// Only used by the public service. No loading of private sessions, player files, or vaults.
import {randomBytes,createHash} from 'node:crypto';
import {assist,capabilities} from './assist.mjs';
import {computePool} from './compute.mjs';
import {validateFan} from '../fan-rules.js';

function respond(res,code,obj){
  if(res.destroyed)return;
  res.writeHead(code,{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(obj));
}
async function parse(req,limit){
  if(req.headers['content-type']?.split(';')[0]!=='application/json')throw Error();
  const chunks=[];let length=0;
  for await(const b of req){if((length+=b.length)>limit)throw Error();chunks.push(b)}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
const fingerprint=value=>createHash('sha256').update(value).digest('hex');
export function publicRoom({origin,origins=[]}){
  const web=new URL(origin);
  if(web.origin!==origin)throw Error('Invalid public origin');
  const partners=new Set(origins.filter(s=>s!==origin));
  const boundTime=Number(process.env.WANQI_LAST_VIDEO_TIME||0);
  const boundVideo=process.env.WANQI_LAST_VIDEO_BV||"";
  const stamp=()=>Date.now();
  const counters=new Map(),grants=new Map();
  const engines=computePool(1);
  const live=new Set();
  // An observed newer upload invalidates older, short-lived grants on this network.
  const confirmed=new Map();
  const trim=(m,max)=>{if(m.size>=max)m.delete(m.keys().next().value)};
  const peer=req=>fingerprint(req.headers['x-real-ip']||req.socket.remoteAddress||'local').slice(0,32);
  const quota=(req,kind,limit)=>{
    const key=peer(req)+kind;
    const at=stamp();
    let item=counters.get(key);
    if(!item||item.stop<=at){trim(counters,5000);item={stop:at+60000,count:0};counters.set(key,item)}
    return ++item.count<=limit;
  };
  const supported=req=>partners.has(req.headers.origin)||req.headers.origin===origin;
  const canAccess=(req,type)=>{
    const ticket=req.headers["x-wanqi-ticket"];
    if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))return false;
    const key=fingerprint(ticket);
    const grant=grants.get(key);
    if(!grant||grant.expiry<stamp()||grant.aid!==confirmed.get(grant.peer)?.aid||grant.origin!==req.headers.origin||grant.peer!==peer(req))return false;
    if(!grant.uses[type])return false;
    grant.uses[type]--;return true;
  };
  async function handle(req,res){
    const path=new URL(req.url,"http://localhost").pathname;
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','camera=(self), microphone=(self), geolocation=()');
    if(!['/status','/compute','/benefits','/speech','/coach'].includes(path)){
      if(req.method==='POST'||req.method==='OPTIONS')return respond(res,404,{error:'not found'});
      return false;
    }
    if(!supported(req))return respond(res,403,{error:"origin"});
    if(partners.has(req.headers.origin)){
      res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Wanqi-Ticket');
      res.setHeader('Access-Control-Max-Age','1800');
    }
    if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
    if(req.method!=='POST')return respond(res,405,{error:'method'});
    const limit={'/compute':40,'/speech':24,'/coach':6,'/status':18,'/benefits':16}[path];
    if(!quota(req,path,limit))return respond(res,429,{error:'busy'});
    const input=await parse(req,path==='/compute'?32768:12000);
    if(!input||typeof input!=='object'||Array.isArray(input))return respond(res,400,{error:'input'});
    if(path==='/status')return respond(res,200,{...capabilities(),scope:'public'});
    if(path==='/compute'){
      const p=peer(req);
      if(live.has(p))return respond(res,429,{error:'busy'});
      const c=new AbortController();
      res.once('close',()=>c.abort());
      if(res.destroyed)return;
      live.add(p);
      try{
        const lines=await engines.run({...input,ms:Math.min(1500,input.ms)},c.signal);
        respond(res,200,{lines,cap:1500});
      }catch(e){respond(res,e.message==="invalid"?400:e.message==="busy"?429:503,{error:'engine'})}
      finally{live.delete(p)}
      return;
    }
    if(!partners.has(req.headers.origin))return respond(res,403,{error:"toy_required"});
    if(path==='/benefits'){
      // Follows Toy's client-side SDK. The returned flags are not a server-signed identity assertion.
      if(!validateFan(input)||input.video.publishTime>Math.floor(stamp()/1000)+60)return respond(res,403,{error:"conditions"});
      const {aid,publishTime,bvid}=input.video;
      if (boundTime>0 && (publishTime<boundTime || (publishTime===boundTime && boundVideo && bvid!==boundVideo)))return respond(res,409,{error:'refresh'});
      const key=peer(req), latest=confirmed.get(key);
      if(latest && latest.until>stamp() && publishTime<latest.time)return respond(res,409,{error:'refresh'});
      trim(confirmed,5000);
      confirmed.set(key,{time:publishTime,aid,until:stamp()+180000});
      for(const [id,g] of grants)if(g.expiry<=stamp() || (g.peer===key && g.aid!==aid))grants.delete(id);
      trim(grants,2048);
      const ticket=randomBytes(32).toString('hex');
      grants.set(fingerprint(ticket),{aid,peer:peer(req),origin:req.headers.origin,expiry:stamp()+180000,uses:{voice:24,coach:6}});
      return respond(res,200,{ticket,features:capabilities()});
    }
    const task=path==='/speech'?'voice':'coach';
    if(!canAccess(req,task))return respond(res,403,{error:"verify"});
    if(task==='voice' && (typeof input.text!=='string'||!/(方|棋|手|连|局|子|走|黑|白|红|应|招|杀|炮|车|马|王|将|士|象|兵|卒|河|攻|防|盘|线|边|角|进|退|落|气|提|中|空)/.test(input.text)))return respond(res,400,{error:"speech"});
    return assist(task,input,res,respond);
  }
  return {handle,close:()=>engines.close(),marker:'<meta name="wanqi-public" content="1">',supported,quota};
}
