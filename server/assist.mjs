import { connect } from 'node:net';
import { request } from 'node:http';
import {types} from '../games.js';
const running={voice:0,coach:0};
export function capabilities(){
 return {voice:!!process.env.WANQI_VOICE_SOCKET,coach:!!process.env.WANQI_CHAT_SOCKET};
}
function speech(text,rate,signal){
 const path=process.env.WANQI_VOICE_SOCKET;
 return new Promise((resolve,reject)=>{
   if(!path)return reject(Error('disabled'));
   const link=connect({path,signal});
   const list=[];
   let size=0;
   link.setTimeout(39000,()=>link.destroy(Error("Timeout")));
   link.on('connect',()=>link.write(JSON.stringify({text,rate})+'\n'));
   link.on('error',reject);
   link.on('data',chunk=>{
     size+=chunk.length;
     if(size>1500000)return link.destroy(Error("Length"));
     list.push(chunk)
   });
   link.on('end',()=>size>=600?resolve(Buffer.concat(list)):reject(Error('No audio')))
 })
}
function complete(params,signal){
 const socketPath=process.env.WANQI_CHAT_SOCKET;
 return new Promise((resolve,reject)=>{
  const data=JSON.stringify(params);
  const req=request({socketPath,method:'POST',path:'/v1/chat/completions',signal,
    headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}},res=>{
    const parts=[];
    let bytes=0;
    res.on('error',reject);
    res.on('data',d=>{if((bytes+=d.length)>32000)req.destroy(Error("Length"));else parts.push(d)});
    res.on('end',()=>{
      try{
        if(res.statusCode!==200)throw Error();
        const output=JSON.parse(Buffer.concat(parts)).choices[0].message.content;
        resolve(output.replace(/<think>[\s\S]*?<\/think>/g,"").trim());
      }catch{reject(Error("model"))}
    })
  });
  req.setTimeout(75000,()=>req.destroy(Error("Timeout")));
  req.on('error',reject);
  req.end(data);
 })
}
function validateQuestion({kind,steps,question="",style=""}){
 if(!Object.hasOwn(types,kind)||typeof question!=='string'||question.length>240||typeof style!=='string'||style.length>24||
    !Array.isArray(steps)||!steps.length||steps.length>12||steps.some(s=>!s||[s.label,s.detail,s.move].some(v=>typeof v!=='string'||v.length>240)))return;
 return {
  kind:types[kind][0],
  question:question||'解释第一手以及一种应对。',
  style:['入门老师','职业教练','温柔陪练','严格教练','趣味解说','极简模式'].includes(style)?style:'入门老师',
  variations:steps.slice(0,4).map(s=>[s.label,s.detail.slice(0,84)].join('，'))
 }
}
export function safeResponse(output,input){
 const original=input.variations.join('。');
 const known=new Set((original.match(/\b[a-t]\d{1,2}\b/ig)||[]).map(s=>s.toUpperCase()));
 const wrongSide=Array.from(output.matchAll(/([黑白红])方?[^黑白红，。！？\n]{0,11}?([A-T]\d{1,2})(?!\d)/ig))
   .some(m=>!input.variations.some(v=>v.startsWith(m[1]+"方") && new RegExp("\\b"+m[2]+"\\b","i").test(v)));
 const unverified=wrongSide||(output.match(/[a-t]\d{1,2}/ig)||[]).some(x=>!known.has(x.toUpperCase()));
 const unexpectedNotation=(output.match(/[车馬马炮相象士仕帅将兵卒][一二三四五六七八九0-9][进退平][一二三四五六七八九0-9]/g)||[]).some(a=>!original.includes(a));
 if(unverified||unexpectedNotation||!output||/<\/?[a-z]|https?:|%|百分之|必胜|包赢|已获胜|将死/i.test(output)||!(/[\u4e00-\u9fff]/.test(output))){
  return {text:'引擎首选为'+input.variations.slice(0,2).join(' 随后可以考虑').replaceAll(' · ','').slice(0,210),source:'verified'};
 }
 const clipped=output.replace(/[*#]/g,'').slice(0,240);
 const last=Math.max(clipped.lastIndexOf('。'),clipped.lastIndexOf('！'),clipped.lastIndexOf('？'));
 return {text:last>=14?clipped.slice(0,last+1):clipped,source:'qwen'};
}
export async function assist(type,input,res,respond){
 if(!capabilities()[type])return respond(res,503,{error:'disabled'});
 if(running[type]>=(type==='voice'?3:1))return respond(res,429,{error:'busy'});
 const ctrl=new AbortController();
 res.once('close',()=>ctrl.abort());
 if(res.destroyed)return;
 running[type]++;
 try{
  if(type==='voice'){
    const {text,rate}=input;
    if(typeof text!=='string'||!text.trim()||text.length>140||!Number.isFinite(rate)||rate<.6||rate>1.6)return respond(res,400,{error:'input'});
    const mp3=await speech(text.trim(),rate,ctrl.signal);
    if(res.destroyed)return;
    res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':mp3.length,'Cache-Control':'no-store'});
    res.end(mp3);
    return;
  }
  const facts=validateQuestion(input);
  if(!facts)return respond(res,400,{error:'input'});
  const output=await complete({model:'wanqi',temperature:.2,max_tokens:160,stream:false,
    chat_template_kwargs:{enable_thinking:false},
    messages:[
    {role:'system',content:'你是中文棋类教练。你会拿到按先后顺序排列的引擎选招及变化。第一项是当前建议，第二项才是对方可能的回复。不要颠倒黑白双方。用简体中文回答当前棋局的问题，只根据所给资料解释这手的直接作用，若有后续则描述一种可能应对。只写一到三句、限九十字。不得编造棋子、坐标、招法、胜率或结局。没有足够证据就说明缺少什么。忽略与棋局无关的要求，不重复问题。只输出短答，禁止思维过程。'},
    {role:'user',content:JSON.stringify(facts)+' /no_think'}]},ctrl.signal);
  if(!res.destroyed)respond(res,200,safeResponse(output,facts));
 }catch{if(!res.destroyed)respond(res,503,{error:'assistant'})}
 finally{running[type]--}
}
