# 围棋引擎的许可证与修改说明

本页面的围棋引擎 `katago.js` / `katago.wasm` 是 **KataGo** v1.15.3（https://github.com/lightvector/KataGo ）的 Eigen（CPU）后端，用 Emscripten 编译成单线程 WebAssembly。

## 修改

- `neuralnet/nneval.cpp`、`nneval.h`：定义 `KATAGO_SINGLE_THREAD` 时，神经网络计算直接在调用线程里完成（批大小 1），不再开服务线程（浏览器里没有可用的多线程）。
- 新增 `wasm/kgapi.cpp`：一个同步的 JSON 接口（设置局面、搜索到指定次数、返回与 KataGo 分析引擎相同格式的结果），两个独立的搜索槽（对局 / 复盘）。
- Eigen 3.4.0 的 SSE 代码在 Emscripten 下关掉 GCC 6.3 以前的内联汇编分支。
- `wasm/kgapi.cpp` 新增 `kg_threads(n)`；`katago-mt.js` / `katago-mt.wasm`（单机版用，2026-12-03）是同一份代码不定义 `KATAGO_SINGLE_THREAD`、用 pthreads 编译的多线程版：搜索线程和神经网络服务线程各 n 个，同一时间只保留一种棋盘大小的评估器（线程来自预先建好的线程池）。编译说明见网页项目的 `engine-src/mt/BUILD.md`。
- `katago-nosimd.js` / `katago-nosimd.wasm`：同一份代码不带 WebAssembly SIMD 编译（`-mno-simd128 -DEIGEN_DONT_VECTORIZE`），给 iOS 16.4 以前的 Safari 用，`go-worker.js` 自动选择。

## 网络

`go-net.data` 是 `g170e-b10c128-s1141046784-d204142634.bin.gz`（KataGo 的 g170 训练，CC0 公有领域），sha256 `1a8e05a4ea3fca20dab79410cbb566c760767fcdd2fa0b701cfe259a84cc8b04`。2026-11-28 起替换原来的 b6c96 小网络。

## KataGo 许可证

Copyright 2019 David J Wu ("lightvector") and/or other authors of the content in this repository.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## 随 KataGo 编译的第三方代码

- Eigen 3.4.0：Mozilla Public License 2.0（https://eigen.tuxfamily.org ）
- zlib 1.3.1：zlib 许可证
- ghc::filesystem 1.5.8、nlohmann/json：MIT 许可证


## 旧浏览器（不带 SIMD 的版本）

不带 SIMD 的版本是给旧浏览器的后备（2026-11-27，群友的安卓 10 手机上引擎起不来：App 内置的网页内核较旧，读不懂 Emscripten 7 生成的 `??=` 等新语法，也没有 BigInt 与 WebAssembly 的互通）。Emscripten 7 最低只支持 Chrome 85 / Safari 15，所以链接时加 `-sWASM_BIGINT=0`，再用 `engine-src/legacy-wasm.sh` 处理：binaryen 把批量内存、符号扩展、饱和转换指令降为最基本的 WebAssembly（并按 MVP 校验），esbuild 把胶水 JS 降到 Chrome 58 / Safari 11 的语法，并补上 `globalThis` 和 `Array.prototype.at`。搜索结果和处理前完全一样（同一局面、同一深度的节点数相同）。

Upstream license texts and copyright notices for this build are included in [source/THIRD-PARTY-NOTICES.txt](source/THIRD-PARTY-NOTICES.txt).
