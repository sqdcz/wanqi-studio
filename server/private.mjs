import {assist,capabilities} from './assist.mjs';
import {computePool} from './compute.mjs';
import {createHash, randomBytes, timingSafeEqual} from "node:crypto";
import {readFile, mkdir, rename, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {readFileSync} from "node:fs";

const sha = value => createHash('sha256').update(value).digest();
const hex = /^[0-9a-f]{64}$/;
const maxFile = 3 * 1024 * 1024;
const lifetime = 7 * 24 * 3600;
const respond = (res, code, value) => {
  res.writeHead(code,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  res.end(JSON.stringify(value));
};
async function body(req,limit){
  if (req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json') throw Error('format');
  let chunks=[], size=0;
  for await(const data of req){
    if ((size+=data.length)>limit) throw Error('size');
    chunks.push(data);
  }
  const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!parsed || typeof parsed!=='object'||Array.isArray(parsed)) throw Error('format');
  return parsed;
}

// Optional internet deployment. No access code or credentials are embedded in the static build.
export function createPrivateSite({accessFile,store,origins=[],basePath='/',secure=true,origin}){
  if(!accessFile || !origin || new URL(origin).origin!==origin || (secure && !origin.startsWith('https://')))throw Error('Missing private site configuration');
  if(!/^\/(?:[a-z0-9_-]+\/)*$/i.test(basePath))throw Error('Invalid site prefix');
  const partners=new Set(origins.filter(s=>s.startsWith("https://") && new URL(s).origin===s && s!==origin));
  const hash=readFileSync(accessFile,'utf8').trim();
  if(!hex.test(hash))throw Error('Invalid access hash');
  const expected=Buffer.from(hash,'hex');
  const login=readFileSync(new URL('./welcome.html',import.meta.url),'utf8');
  const engines=computePool(2);
  const sessions=new Map(), failures=new Map(), writing=new Set();
  const ip=req=>req.headers['x-real-ip']||req.socket.remoteAddress;
  const now=()=>Date.now();
  const underLimit=key=>{
    const slot=failures.get(key);
    if(!slot||slot.until<=now()){failures.delete(key);return true}
    return slot.count<10;
  };
  const accepts=(key,input)=>{
    if(!underLimit(key))return false;
    if(typeof input==='string' && input.length<=100 && timingSafeEqual(sha(input.trim()),expected)){
      failures.delete(key); return true;
    }
    const value=failures.get(key)||{count:0,until:now()+120000};
    value.count++;
    if(failures.size>=4096)failures.delete(failures.keys().next().value);
    failures.set(key,value);
    return false;
  };
  const cookieToken=req=>(req.headers.cookie||'').match(/(?:^|;\s*)wanqi_sid=([0-9a-f]{64})(?:;|$)/)?.[1]||'';
  const token=req=>partners.has(req.headers.origin)?req.headers['x-wanqi-ticket']:cookieToken(req);
  function active(id,from){
    const item=sessions.get(id);
    if(!item)return false;
    if(item.until<=now()){sessions.delete(id);return false}
    return item.from===from;
  }
  function identified(req){
    const id=token(req);
    if(!id)return false;
    return active(id,partners.has(req.headers.origin)?req.headers.origin:origin);
  }
  function cookie(res,id){
    res.setHeader('Set-Cookie',`wanqi_sid=${id}; Path=${basePath}; HttpOnly; SameSite=Strict; Max-Age=${id?lifetime:0}${secure?'; Secure':''}`);
  }
  function allowed(req){
    return req.headers.origin === (origin || (secure?'https://':'http://')+req.headers.host);
  }
  async function sync(req,res){
    const input=await body(req,maxFile+2048);
    const {id,version,blob}=input;
    if(!hex.test(id)||typeof id!=='string')return respond(res,400,{error:'id'});
    const path=join(store,id+'.json');
    if(writing.has(id))return respond(res,409,{error:'retry'});
    writing.add(id);
    try{
      let prev={version:0};
      try{ prev=JSON.parse(await readFile(path,'utf8')); }catch(e){if(e.code!=='ENOENT')throw e}
      if(input.action==='read')return respond(res,200,prev);
      if(input.action!=='save'||typeof blob!=='string'||!/^[-_A-Za-z0-9]{40,}$/.test(blob))return respond(res,400,{error:'blob'});
      if(blob.length>maxFile)return respond(res,413,{error:'size'});
      if(version!==prev.version)return respond(res,409,{error:'conflict'});
      const update={version:prev.version+1,modified:now(),blob};
      await mkdir(store,{recursive:true,mode:0o700});
      await writeFile(path+'.tmp',JSON.stringify(update),{mode:0o600});
      await rename(path+'.tmp',path);
      respond(res,200,{version:update.version,modified:update.modified});
    }finally{writing.delete(id)}
  }
  async function handle(req,res){
    const path=new URL(req.url,'http://local').pathname;
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(self), microphone=(self), geolocation=()');
    if(['/session','/logout','/vault','/compute','/speech','/coach','/status'].includes(path)){
      const partner=partners.has(req.headers.origin);
      if(!allowed(req)&&!partner)return respond(res,403,{error:'origin'});
      if(partner){
        res.setHeader("Access-Control-Allow-Origin",req.headers.origin);
        res.setHeader("Vary","Origin");
        res.setHeader("Access-Control-Allow-Headers","Content-Type, X-Wanqi-Ticket");
        res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
        res.setHeader("Access-Control-Max-Age","3600");
        if(req.method==="OPTIONS"){res.writeHead(204);res.end();return}
      }
      if(path==='/session'){
        const key=ip(req);
        if(!underLimit(key))return respond(res,429,{error:'wait'});
        const d=await body(req,512);
        if(!accepts(key,d.code))return respond(res,401,{error:'access'});
        const id=randomBytes(32).toString('hex');
        for(const [k,t] of sessions)if(t.until<=now())sessions.delete(k);
        if(sessions.size>=2048)sessions.delete(sessions.keys().next().value);
        sessions.set(id,{until:now()+(partner?43200:lifetime)*1000,from:req.headers.origin});
        if(partner)return respond(res,200,{ticket:id,features:capabilities()});
        cookie(res,id);return respond(res,200,{ok:true});
      }
      if(!identified(req))return respond(res,401,{error:'login'});
      if(path==='/logout'){
        if(req.method!=='POST')return respond(res,405,{});
        sessions.delete(token(req));if(!partner)cookie(res,'');return respond(res,200,{ok:true});
      }
      if(path==='/status'){
        await body(req,256);return respond(res,200,capabilities())
      }
      if(path==='/speech'||path==='/coach'){
        return assist(path==='/speech'?'voice':'coach',await body(req,16000),res,respond)
      }
      if(path==='/compute'){
        const task=await body(req,32768);
        const controller=new AbortController();
        res.once('close',()=>controller.abort());
        if(res.destroyed)return;
        try{
          const lines=await engines.run(task,controller.signal);
          if(!res.destroyed)return respond(res,200,{lines});
        }catch(e){
          if(!res.destroyed)return respond(res,e.message==='invalid'?400:e.message==='busy'?429:503,{error:e.message==='busy'?'busy':'analysis'});
        }
        return;
      }
      return sync(req,res);
    }
    if(!identified(req)){
      if(path!=='/' && path!=='/index.html')return respond(res,401,{error:'login'});
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
      res.end(login);return;
    }
    // Keep this page out of shared caches. A new request must pass the gate.
    return false;
  }
  return {
    handle, identified, close:()=>engines.close(),
    socket(req){return {ok:allowed(req)&&identified(req),ip:ip(req),from:req.headers.origin}},
    allowSocket(info,code,ticket){return info?.ok||(partners.has(info.from)&&active(ticket,info.from))||accepts(info.ip,code)},
    marker:'<meta name="wanqi-private" content="1"><meta name="wanqi-features" content="'+Object.keys(capabilities()).filter(k=>capabilities()[k]).join(' ')+'">'
  }
}
