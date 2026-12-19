// SPDX-License-Identifier: GPL-3.0-or-later
// Classic Worker. Only one engine is resident. See NOTICE.md for sources.
let mod, path, output
const read=async file=>{
  if(self.localRead)return self.localRead(file)
  const res=await fetch(path+file)
  if(!res.ok) throw Error(file+' '+res.status)
  if(!res.body?.getReader)return new Uint8Array(await res.arrayBuffer())
  const reader=res.body.getReader(), chunks=[]
  let total=0,stamp=0
  const size=Number(res.headers.get('content-length'))||0
  for(;;){
    const item=await reader.read()
    if(item.done)break
    chunks.push(item.value)
    total+=item.value.length
    if(performance.now()-stamp>480 || total===size){
      stamp=performance.now()
      self.postMessage({progress:{file,bytes:total,size}})
    }
  }
  const buffer=new Uint8Array(total)
  let at=0
  for(const chunk of chunks){buffer.set(chunk,at);at+=chunk.length}
  return buffer
}
async function network(file){
  const {instance:{exports:x}}=await WebAssembly.instantiate(await read('unxz.wasm'),{env:{emscripten_notify_memory_growth(){}}})
  x._initialize()
  const data=await read(file+'.net.data'), p=x.malloc(data.length), cap=12<<20, q=x.malloc(cap)
  new Uint8Array(x.memory.buffer).set(data,p)
  const n=x.unpack(p,data.length,q,cap)
  if(n<=0) throw Error('五子棋网络解压失败')
  // Rapfi consumes LZ4 frames, while the npm package distributes XZ over raw weights.
  // Independent 4 MiB blocks, no optional checksums, little-endian uncompressed size.
  const size=4<<20, raw=new Uint8Array(x.memory.buffer,q,n)
  const frame=new Uint8Array(7+n+Math.ceil(n/size)*4+4)
  frame.set([4,34,77,24,96,112,115])
  const view=new DataView(frame.buffer)
  for(let i=0,j=7;i<n;i+=size){const block=raw.subarray(i,i+size);view.setUint32(j,0x80000000+block.length,true);frame.set(block,j+4);j+=4+block.length}
  return frame
}
async function boot(kind){
  const renju=kind==='renju'
  if(renju)kind='gomoku'
  path=kind+'/'
  const simd=WebAssembly.validate(Uint8Array.of(0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11))
  const name={go:'katago',chess:'stockfish',xiangqi:'kuihuafish',gomoku:'rapfi'}[kind]+(simd?'':'-nosimd')
  importScripts(path+name+'.js')
  const options={locateFile:()=>new URL(path+name+'.wasm',self.location.href).href}
  options.wasmBinary=await read(name+'.wasm')
  if(kind==='gomoku'){
    const files={'config.toml':await read('config.data'),'model210901.bin':await read('model210901.data')}
    for (const id of renju?['renju-black','renju-white']:['freestyle']) files[id+'.bin.lz4']=await network(id)
    return Rapfi({...options,preRun:[m=>{for(const [f,v] of Object.entries(files))m.FS.writeFile(f,v)}],onReceiveStdout:s=>output?.(s)})
  }
  const net=await read(kind+'-net.data')
  if(kind==='go'){
    const m=await KataGoModule(options)
    m.FS.writeFile('model.bin.gz',net)
    if(!m.ccall('kg_init','number',['string'],['model.bin.gz'])) throw Error('KataGo 初始化失败')
    return m
  }
  const chess=kind==='chess',file=chess?'nn-37f18f62d772.nnue':'xiangqi-c07e94a5c7cb.nnue'
  const raw=await new Response(new Blob([net]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const m=await (chess?Stockfish:KuihuaFish)({...options,preRun:[m=>m.FS.writeFile(file,new Uint8Array(raw))]})
  m.addMessageListener(s=>output?.(s));m.postMessage('setoption name MultiPV value 3')
  return m
}
function uci({kind,fen,ms}){
  const w=kind==='chess'?8:9, pos=(f,r)=>(w-Number(r))*w+f.charCodeAt(0)-97
  const move=s=>({from:pos(s[0],s[1]),to:pos(s[2],s[3]),...(s[4]?{promotion:s[4]}:{})})
  if(!fen||/[\r\n]/.test(fen))throw Error('FEN 无效')
  const rows=[]
  return new Promise(resolve=>{
    output=line=>{
      const info=line.match(/depth (\d+).*?multipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)/)
      if(info){
        const [,depth,i,type,val,moves]=info,pv=moves.trim().split(/\s+/).map(move)
        rows[i]={...pv[0],score:type==='cp'?+val:Math.sign(+val)*30000,note:`深度 ${depth} · ${type==='cp'?(val/100).toFixed(2):'#'+val}`,pv}
      }
      if(line.startsWith('bestmove ')){
        const best=line.split(' ')[1]
        if(!/^[a-i]\d[a-i]\d/.test(best))return resolve([])
        const m=move(best),same=r=>r.from===m.from&&r.to===m.to
        resolve([rows.find(r=>r&&same(r))||{...m,pv:[m],score:0,note:'主变'},...rows.filter(r=>!same(r))].slice(0,3))
      }
    }
    mod.postMessage('position fen '+fen);mod.postMessage('go movetime '+ms)
  })
}
function gomoku({b,t,ms,kind}){
  const n=Math.sqrt(b.length),stones=[],rows=new Map(),move=to=>({from:-1,to})
  b.forEach((v,i)=>{if(v)stones.push(`${i%n},${Math.floor(i/n)},${v===t?1:2}`)})
  let best
  output=line=>{
    if(line.includes('Evaluator mix9svq disabled')||line.includes('Unknown rule id'))throw Error(line)
    const hit=line.match(/^MESSAGE Depth (\d+).*?Eval (\S+).*?\| ([A-Z]\d+.*)$/)
    if(hit){
      const pv=hit[3].match(/[A-Z]\d+/g).map(s=>move((+s.slice(1)-1)*n+s.charCodeAt(0)-65))
      const to=pv[0].to
      if(pv.length===1 && rows.get(to)?.pv.length>1)return
      rows.delete(to);rows.set(to,{...move(to),score:Number(hit[2])||0,note:`深度 ${hit[1]} · ${hit[2]}`,pv})
    }
    if(/^\d+,\d+$/.test(line)){const [x,y]=line.split(',').map(Number);best=y*n+x}
  }
  for(const cmd of ['START '+n,'INFO rule '+(kind==='renju'?4:0),'INFO timeout_turn '+ms,'INFO time_left 9999999','INFO max_memory 16777216',stones.length?['BOARD',...stones,'DONE'].join('\n'):'BEGIN']) mod.sendCommand(cmd)
  if(best==null)return []
  const primary=rows.get(best)||{...move(best),score:0,note:'最佳落点',pv:[move(best)]}
  rows.delete(best)
  return [primary,...Array.from(rows.values()).reverse().slice(0,2).map(r=>({...r,note:'浅层候选 · '+r.note}))]
}
function go({b,t,ms,komi,history}){
  const size=Math.sqrt(b.length),side=t===1?'B':'W', initialStones=[]
  const stone=(c,i)=>[c,i%size,Math.floor(i/size)]
  b.forEach((v,i)=>{if(v)initialStones.push(stone(v===1?'B':'W',i))})
  const query={size,initialStones,initialPlayer:side,toPlay:side,komi:komi??7.5,maxTime:ms/1000,visits:100000,pvLen:12}
  const moves=history.map((i,j)=>i<0?[j%2?'W':'B',-1,-1]:stone(j%2?'W':'B',i))
  if(history.length && history.length%2===(t===1?0:1) && initialStones.every(([c,x,y])=>moves.some(m=>m[0]===c&&m[1]===x&&m[2]===y))){
    delete query.initialStones;query.initialPlayer='B';query.moves=moves
  }
  const result=JSON.parse(mod.ccall('kg_query','string',['string'],[JSON.stringify(query)]))
  if(result.error) throw Error(result.error)
  const move=s=>({from:-1,to:s==='pass'?-1:(size-Number(s.slice(1)))*size+'ABCDEFGHJKLMNOPQRST'.indexOf(s[0])})
  return result.moveInfos.sort((a,b)=>a.order-b.order).slice(0,3).map(r=>({...move(r.move),score:Math.round(t*r.scoreLead*100),note:`${r.visits} 次访问 · 胜率 ${((t===1?r.winrate:1-r.winrate)*100).toFixed(1)}%`,pv:r.pv.map(move)}))
}
self.onmessage=async({data:q})=>{
  try{mod??=await boot(q.kind);self.postMessage(await (q.kind==='go'?go:['gomoku','renju'].includes(q.kind)?gomoku:uci)(q))}
  catch(e){self.postMessage({error:String(e)})}
}
