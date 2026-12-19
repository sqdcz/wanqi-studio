import { writeFileSync, readdirSync } from "node:fs";
const files = [
  "index.html",
  "manifest.webmanifest",
  "icon.png",
  "mini.png",
  "lobby.svg",
  ...readdirSync("dist/assets").map((a) => "assets/" + a),
];
writeFileSync(
  "dist/sw.js",
  `const name='wanqi-'+self.registration.scope+'-${Date.now()}', core=${JSON.stringify(files)};
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(core)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('wanqi-'+self.registration.scope+'-')&&k!==name)await caches.delete(k);await clients.claim()})()));
self.addEventListener('fetch',e=>{const url=e.request.url;if(e.request.method!=='GET'||!url.startsWith(self.registration.scope))return;
const file=url.slice(self.registration.scope.length).split('?')[0]||'index.html';if(!core.includes(file)&&!file.startsWith('pro/'))return;
e.respondWith((async()=>{const c=await caches.open(name),hit=await c.match(file);if(hit)return hit;const r=await fetch(e.request);if(r.ok)try{await c.put(file,r.clone())}catch{}return r})())})`,
);
