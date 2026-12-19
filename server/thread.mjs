// The browser and server use the same engine adapter and numerical model.
import {parentPort,workerData} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const localRequire=createRequire(import.meta.url);
const {kind}=workerData;
const directory=kind==='renju'?'gomoku':kind;
const [name,entry]=({gomoku:['rapfi','Rapfi'],go:['katago','KataGoModule'],chess:['stockfish','Stockfish'],xiangqi:['kuihuafish','KuihuaFish']})[directory];
const base=new URL('../dist/pro/',import.meta.url);
globalThis.self={
  location:{href:new URL('worker.js',base).href},
  localRead:(filename)=>{
    if(!/^[a-z0-9._-]+$/i.test(filename))throw Error('resource');
    return new Uint8Array(readFileSync(new URL(directory+'/'+filename,base)));
  },
  postMessage:value=>parentPort.postMessage(value)
};
globalThis.importScripts=(requested)=>{
  if(requested!==directory+'/'+name+'.js')throw Error('unexpected engine');
  globalThis[entry]=localRequire('./runtime/'+name+'.cjs');
};
await import('../dist/pro/worker.js');
parentPort.on('message',data=>self.onmessage({data}));
