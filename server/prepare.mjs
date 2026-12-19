// Load the unmodified upstream Emscripten modules as CommonJS in Node workers.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {createHash} from "node:crypto";
const out=new URL("./runtime/",import.meta.url);mkdirSync(out,{recursive:true});
for(const [k,m] of Object.entries({gomoku:"rapfi",go:"katago",chess:"stockfish",xiangqi:"kuihuafish"})){
  const base=new URL("../dist/pro/"+k+"/",import.meta.url);
  const bytes=readFileSync(new URL(m+".js",base));
  const hash=createHash("sha256").update(bytes).digest("hex");
  if(!readFileSync(new URL("README.md",base),"utf8").includes(hash))throw Error("Unexpected engine hash "+k);
  writeFileSync(new URL(m+".cjs",out),bytes);
}
