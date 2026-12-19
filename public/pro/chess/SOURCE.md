# 国际象棋引擎源码说明（GPL-3.0）

网页里的国际象棋引擎是 **[Stockfish](https://github.com/official-stockfish/Stockfish) 18** 的修改版。修改的地方只有两处：只用 Stockfish 自带的小神经网络；编成单线程 WebAssembly，放在网页里运行。

网页用的文件：
- `stockfish.js` / `stockfish.wasm`；
- 不带 SIMD 的 `stockfish-nosimd.js` / `stockfish-nosimd.wasm`，给旧浏览器用；
- `chess-net.data`，即神经网络。

按 GNU GPL v3 发布，许可证全文见 [COPYING.md](COPYING.md)，作者名单见 [AUTHORS.md](AUTHORS.md)。按 GPL-3.0 第 5a 条，引擎的 UCI 名称写明了修改：`id name Stockfish 18 lite (modified 2026-12-03: small network only, single-threaded)`。

## 对应源码

- Stockfish：https://github.com/official-stockfish/Stockfish ，标签 `sf_18`，提交 `cb3d4ee`（“Stockfish 18”）。
- 本站的修改（2026-12-03），完整补丁在本文最后：
  1. **只用小网络**（编译开关 `SMALLNET_ONLY`）。
     - Stockfish 18 带两个网络：主网络 `nn-c288c895ea92`（109 MB）和小网络 `nn-37f18f62d772`（3.5 MB），原版只在一方明显占优时才用小网络。
     - 主网络放不进网页（B站 Toy 整个包限 50 MB），所以这里所有局面都用小网络评估，其余的评估合成没有改：复杂度、子力、乐观值、五十回合衰减照旧。
     - 主网络的结构缩成象征性的大小（64 维），不加载、不评估，几乎不占内存。
     - lichess 网页上“Stockfish 17.1 · 7MB”那一档也是这样只用小网络。
     - 小网络 `nn-37f18f62d772` 是官方最后一个小网络：Stockfish 17、17.1、18 都带它，Stockfish 19 起取消了小网络。
  2. **单线程运行**：网页没有跨源隔离，用不了多线程。
     - 搜索任务直接在当前线程上执行；UCI 命令循环在 WebAssembly 里用 Asyncify 等待网页发来的命令。
     - 和本站的象棋引擎“葵花鱼”用的是同一套做法。
  3. **网络不内嵌**进程序（`NNUE_EMBEDDING_OFF`）：由网页下载 `chess-net.data`，解压后写进引擎的虚拟文件系统，文件名就是默认的小网络名 `nn-37f18f62d772.nnue`。
  4. 引擎名称加上“lite (modified …)”字样，见上。
- **神经网络**：`nn-37f18f62d772.nnue`，sha256 `37f18f62d772f3107e1d6aaca3898c130c3c86f2ab63e6555fbbca20635a899d`。它由 Stockfish 开发组训练，随 Stockfish 一起按 GPL-3.0 发布；训练数据部分来自 Leela Chess Zero 项目，该数据按 Open Database License（ODbL）提供。`chess-net.data` 就是这个文件 gzip 压缩后的结果。
- **核对**：
  - 原生版用同一补丁编译，`go depth 16` 正常搜索，能找到一步杀（学者杀 Qxf7#）；
  - Node 里 WebAssembly 版每秒约 90 万节点（SIMD），不带 SIMD 的约 55 万。

## 编译方法

```
git clone https://github.com/official-stockfish/Stockfish && cd Stockfish
git checkout sf_18
git apply stockfish18-lite.patch          # 下方补丁（也在网页项目的 engine-src/chess/）
cd src && source <emsdk>/emsdk_env.sh     # Emscripten 7.0.1
./build-wasm.sh simd                      # -> ../out/stockfish.js / stockfish.wasm
LEGACY_WASM=<网页项目>/engine-src/legacy-wasm.sh ./build-wasm.sh nosimd
                                          # -> ../out/stockfish-nosimd.js / stockfish-nosimd.wasm
curl -O https://data.stockfishchess.org/nn/nn-37f18f62d772.nnue
gzip -9 -n -c nn-37f18f62d772.nnue > chess-net.data
```

## 补丁（stockfish18-lite.patch）

```diff
diff --git a/src/build-wasm.sh b/src/build-wasm.sh
new file mode 100755
index 0000000..05643e5
--- /dev/null
+++ b/src/build-wasm.sh
@@ -0,0 +1,51 @@
+#!/bin/bash
+# Stockfish 18, small network only (the web app's chess engine) -> single-threaded WebAssembly
+#   ./build-wasm.sh simd    -> ../out/stockfish.js / stockfish.wasm (WebAssembly SIMD)
+#   ./build-wasm.sh nosimd  -> ../out/stockfish-nosimd.js / stockfish-nosimd.wasm
+#                              (MVP WebAssembly, legacy glue JS for old browsers)
+# The no-SIMD build is linked with -sWASM_BIGINT=0 and post-processed by the
+# web app's engine-src/legacy-wasm.sh (path in LEGACY_WASM).
+set -e
+VARIANT=${1:-simd}
+EMSDK_ENV=${EMSDK_ENV:-/home/user/build/emsdk/emsdk_env.sh}
+LEGACY_WASM=${LEGACY_WASM:-/home/user/yijian-xiangqi-prototype/xiangqi-web/engine-src/legacy-wasm.sh}
+OUTDIR=${OUTDIR:-../out}
+source "$EMSDK_ENV" >/dev/null 2>&1
+cd "$(dirname "$0")"
+
+SRCS=$(find . \( -path './emscripten' -o -path './wasm-obj' \) -prune -o -name '*.cpp' -print | sed 's|^\./||' | sort)
+CXXFLAGS="-std=c++17 -O3 -funroll-loops -DNDEBUG -DSINGLE_THREAD -DIS_64BIT -DNO_PREFETCH -DUSE_POPCNT -DSMALLNET_ONLY -DNNUE_EMBEDDING_OFF -fno-exceptions -Wno-deprecated"
+LDFLAGS=""
+OUT=stockfish
+if [ "$VARIANT" = simd ]; then
+  CXXFLAGS="$CXXFLAGS -msimd128 -msse -msse2 -msse3 -mssse3 -msse4.1 -DUSE_SSE2 -DUSE_SSSE3 -DUSE_SSE41"
+else
+  OUT=stockfish-nosimd
+  CXXFLAGS="$CXXFLAGS -mcpu=mvp"
+  LDFLAGS="-sWASM_BIGINT=0"
+fi
+mkdir -p wasm-obj/$VARIANT "$OUTDIR"
+OBJS=""
+for f in $SRCS; do
+  o=wasm-obj/$VARIANT/$(echo $f | tr '/' '_' | sed 's/\.cpp$/.o/')
+  em++ $CXXFLAGS -c $f -o $o &
+  OBJS="$OBJS $o"
+  while [ $(jobs -r | wc -l) -ge ${JOBS:-4} ]; do sleep 0.2; done
+done
+wait
+LINKDIR=wasm-obj/$VARIANT/link
+mkdir -p $LINKDIR
+em++ $CXXFLAGS $LDFLAGS $OBJS -o $LINKDIR/$OUT.js \
+  --pre-js emscripten/preamble.js \
+  -s MODULARIZE=1 -s EXPORT_NAME=Stockfish -s ENVIRONMENT=web,worker,node \
+  -s ASYNCIFY=1 -s 'ASYNCIFY_IMPORTS=["emscripten_utils_getline_impl"]' \
+  -s ASYNCIFY_IGNORE_INDIRECT=1 \
+  -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=67108864 -s MAXIMUM_MEMORY=1073741824 -s STACK_SIZE=8388608 \
+  -s FILESYSTEM=1 -s FORCE_FILESYSTEM=1 -s 'EXPORTED_RUNTIME_METHODS=["FS","HEAPU8"]' \
+  -s ALLOW_UNIMPLEMENTED_SYSCALLS -s ASSERTIONS=0 --closure 0
+if [ "$VARIANT" = simd ]; then
+  cp $LINKDIR/$OUT.js $LINKDIR/$OUT.wasm "$OUTDIR"/
+  ls -la "$OUTDIR/$OUT.js" "$OUTDIR/$OUT.wasm"
+else
+  bash "$LEGACY_WASM" $LINKDIR/$OUT.js $LINKDIR/$OUT.wasm "$OUTDIR/$OUT.js" "$OUTDIR/$OUT.wasm"
+fi
diff --git a/src/emscripten/preamble.js b/src/emscripten/preamble.js
new file mode 100644
index 0000000..513b9d8
--- /dev/null
+++ b/src/emscripten/preamble.js
@@ -0,0 +1,22 @@
+// Single-threaded preamble: commands are queued from JS and consumed by the
+// Asyncify-suspended UCI loop; output lines go to registered listeners.
+class Queue {
+  constructor() { this.getter = null; this.list = []; }
+  async get() {
+    if (this.list.length > 0) return this.list.shift();
+    return await new Promise((resolve) => (this.getter = resolve));
+  }
+  put(x) {
+    if (this.getter) { const g = this.getter; this.getter = null; g(x); return; }
+    this.list.push(x);
+  }
+}
+Module["queue"] = new Queue();
+Module["postMessage"] = (cmd) => Module["queue"].put(cmd);
+const listeners = [];
+Module["addMessageListener"] = (l) => listeners.push(l);
+Module["removeMessageListener"] = (l) => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
+Module["print"] = Module["printErr"] = (data) => {
+  if (listeners.length === 0) { console.log(data); return; }
+  for (const l of listeners) l(data);
+};
diff --git a/src/emscripten/utils.h b/src/emscripten/utils.h
new file mode 100644
index 0000000..6861252
--- /dev/null
+++ b/src/emscripten/utils.h
@@ -0,0 +1,22 @@
+#include <emscripten.h>
+#include <string>
+
+EM_JS(const char*, emscripten_utils_getline_impl, (), {
+  const toHeap = (js_str) => {
+    const num_bytes = lengthBytesUTF8(js_str) + 1;
+    const ptr = _malloc(num_bytes);
+    stringToUTF8(js_str, ptr, num_bytes);
+    return ptr;
+  };
+
+  return Asyncify.handleAsync(async () => {
+    const command = await Module["queue"].get();
+    return toHeap(command);
+  });
+});
+
+void emscripten_utils_getline(std::string& result) {
+  const char* ptr = emscripten_utils_getline_impl();
+  result = ptr;
+  std::free((void*)ptr);
+}
diff --git a/src/engine.cpp b/src/engine.cpp
index dfd2099..a09d442 100644
--- a/src/engine.cpp
+++ b/src/engine.cpp
@@ -260,7 +260,9 @@ void Engine::set_ponderhit(bool b) { threads.main_manager()->ponder = b; }
 // network related
 
 void Engine::verify_networks() const {
+#ifndef SMALLNET_ONLY
     networks->big.verify(options["EvalFile"], onVerifyNetworks);
+#endif
     networks->small.verify(options["EvalFileSmall"], onVerifyNetworks);
 
     auto statuses = networks.get_status_and_errors();
@@ -296,7 +298,9 @@ void Engine::verify_networks() const {
 
 void Engine::load_networks() {
     networks.modify_and_replicate([this](NN::Networks& networks_) {
+#ifndef SMALLNET_ONLY
         networks_.big.load(binaryDirectory, options["EvalFile"]);
+#endif
         networks_.small.load(binaryDirectory, options["EvalFileSmall"]);
     });
     threads.clear();
@@ -304,6 +308,10 @@ void Engine::load_networks() {
 }
 
 void Engine::load_big_network(const std::string& file) {
+#ifdef SMALLNET_ONLY
+    (void) file;
+    return;
+#endif
     networks.modify_and_replicate(
       [this, &file](NN::Networks& networks_) { networks_.big.load(binaryDirectory, file); });
     threads.clear();
diff --git a/src/evaluate.cpp b/src/evaluate.cpp
index 745bd3e..957e419 100644
--- a/src/evaluate.cpp
+++ b/src/evaluate.cpp
@@ -58,6 +58,10 @@ Value Eval::evaluate(const Eval::NNUE::Networks&    networks,
 
     assert(!pos.checkers());
 
+#ifdef SMALLNET_ONLY
+    auto [psqt, positional] = networks.small.evaluate(pos, accumulators, caches.small);
+    Value nnue              = (125 * psqt + 131 * positional) / 128;
+#else
     bool smallNet           = use_smallnet(pos);
     auto [psqt, positional] = smallNet ? networks.small.evaluate(pos, accumulators, caches.small)
                                        : networks.big.evaluate(pos, accumulators, caches.big);
@@ -71,6 +75,7 @@ Value Eval::evaluate(const Eval::NNUE::Networks&    networks,
         nnue                       = (125 * psqt + 131 * positional) / 128;
         smallNet                   = false;
     }
+#endif
 
     // Blend optimism and eval with nnue complexity
     int nnueComplexity = std::abs(psqt - positional);
@@ -107,7 +112,11 @@ std::string Eval::trace(Position& pos, const Eval::NNUE::Networks& networks) {
 
     ss << std::showpoint << std::showpos << std::fixed << std::setprecision(2) << std::setw(15);
 
+#ifdef SMALLNET_ONLY
+    auto [psqt, positional] = networks.small.evaluate(pos, *accumulators, caches->small);
+#else
     auto [psqt, positional] = networks.big.evaluate(pos, *accumulators, caches->big);
+#endif
     Value v                 = psqt + positional;
     v                       = pos.side_to_move() == WHITE ? v : -v;
     ss << "NNUE evaluation        " << 0.01 * UCIEngine::to_cp(v, pos) << " (white side)\n";
diff --git a/src/misc.cpp b/src/misc.cpp
index 5f8f31a..42e20ff 100644
--- a/src/misc.cpp
+++ b/src/misc.cpp
@@ -153,6 +153,11 @@ std::string engine_version_info() {
 #endif
     }
 
+#ifdef SMALLNET_ONLY
+    // GPL-3.0 section 5a: this build is modified (small network only, single-threaded WebAssembly)
+    ss << " lite (modified 2026-12-03: small network only, single-threaded)";
+#endif
+
     return ss.str();
 }
 
diff --git a/src/nnue/nnue_architecture.h b/src/nnue/nnue_architecture.h
index 71fce9b..91d2496 100644
--- a/src/nnue/nnue_architecture.h
+++ b/src/nnue/nnue_architecture.h
@@ -40,7 +40,13 @@ using ThreatFeatureSet = Features::FullThreats;
 using PSQFeatureSet    = Features::HalfKAv2_hm;
 
 // Number of input feature dimensions after conversion
+#ifdef SMALLNET_ONLY
+// Small-network-only build (the web app's chess engine, 2026-12-03): the big network is
+// never loaded or evaluated; it keeps a token size so it takes almost no memory.
+constexpr IndexType TransformedFeatureDimensionsBig = 64;
+#else
 constexpr IndexType TransformedFeatureDimensionsBig = 1024;
+#endif
 constexpr int       L2Big                           = 15;
 constexpr int       L3Big                           = 32;
 
diff --git a/src/nnue/nnue_misc.cpp b/src/nnue/nnue_misc.cpp
index 66a6764..1ec6268 100644
--- a/src/nnue/nnue_misc.cpp
+++ b/src/nnue/nnue_misc.cpp
@@ -36,6 +36,12 @@
 #include "network.h"
 #include "nnue_accumulator.h"
 
+#ifdef SMALLNET_ONLY
+    #define SF_TRACE_NET small
+#else
+    #define SF_TRACE_NET big
+#endif
+
 namespace Stockfish::Eval::NNUE {
 
 
@@ -124,7 +130,7 @@ trace(Position& pos, const Eval::NNUE::Networks& networks, Eval::NNUE::Accumulat
 
     // We estimate the value of each piece by doing a differential evaluation from
     // the current base eval, simulating the removal of the piece from its square.
-    auto [psqt, positional] = networks.big.evaluate(pos, *accumulators, caches.big);
+    auto [psqt, positional] = networks.SF_TRACE_NET.evaluate(pos, *accumulators, caches.SF_TRACE_NET);
     Value base              = psqt + positional;
     base                    = pos.side_to_move() == WHITE ? base : -base;
 
@@ -140,7 +146,7 @@ trace(Position& pos, const Eval::NNUE::Networks& networks, Eval::NNUE::Accumulat
                 pos.remove_piece(sq);
 
                 accumulators->reset();
-                std::tie(psqt, positional) = networks.big.evaluate(pos, *accumulators, caches.big);
+                std::tie(psqt, positional) = networks.SF_TRACE_NET.evaluate(pos, *accumulators, caches.SF_TRACE_NET);
                 Value eval                 = psqt + positional;
                 eval                       = pos.side_to_move() == WHITE ? eval : -eval;
                 v                          = base - eval;
@@ -157,7 +163,7 @@ trace(Position& pos, const Eval::NNUE::Networks& networks, Eval::NNUE::Accumulat
     ss << '\n';
 
     accumulators->reset();
-    auto t = networks.big.trace_evaluate(pos, *accumulators, caches.big);
+    auto t = networks.SF_TRACE_NET.trace_evaluate(pos, *accumulators, caches.SF_TRACE_NET);
 
     ss << " NNUE network contributions "
        << (pos.side_to_move() == WHITE ? "(White to move)" : "(Black to move)") << std::endl
diff --git a/src/search.cpp b/src/search.cpp
index 40ba2ef..f305285 100644
--- a/src/search.cpp
+++ b/src/search.cpp
@@ -212,8 +212,10 @@ void Search::Worker::start_searching() {
     // the UCI protocol states that we shouldn't print the best move before the
     // GUI sends a "stop" or "ponderhit" command. We therefore simply wait here
     // until the GUI sends one of those commands.
+#ifndef SINGLE_THREAD
     while (!threads.stop && (main_manager()->ponder || limits.infinite))
     {}  // Busy wait for a stop or a ponder reset
+#endif
 
     // Stop the threads if not already stopped (also raise the stop if
     // "ponderhit" just reset threads.ponder)
diff --git a/src/thread.cpp b/src/thread.cpp
index 441af56..b47f4f7 100644
--- a/src/thread.cpp
+++ b/src/thread.cpp
@@ -40,6 +40,42 @@
 
 namespace Stockfish {
 
+#ifdef SINGLE_THREAD
+// Single-threaded build (WebAssembly without SharedArrayBuffer): every job,
+// the search included, runs synchronously on the calling thread.
+Thread::Thread(Search::SharedState&                    sharedState,
+               std::unique_ptr<Search::ISearchManager> sm,
+               size_t                                  n,
+               size_t                                  numaN,
+               size_t                                  totalNumaCount,
+               OptionalThreadToNumaNodeBinder          binder) :
+    idx(n),
+    idxInNuma(numaN),
+    totalNuma(totalNumaCount),
+    nthreads(sharedState.options["Threads"]) {
+    searching             = false;
+    this->numaAccessToken = binder();
+    this->worker          = make_unique_large_page<Search::Worker>(
+      sharedState, std::move(sm), n, idxInNuma, totalNuma, this->numaAccessToken);
+}
+Thread::~Thread() {}
+void Thread::start_searching() {
+    assert(worker != nullptr);
+    run_custom_job([this]() { worker->start_searching(); });
+}
+void Thread::clear_worker() {
+    assert(worker != nullptr);
+    run_custom_job([this]() { worker->clear(); });
+}
+void Thread::wait_for_search_finished() {}
+void Thread::run_custom_job(std::function<void()> f) {
+    searching = true;
+    f();
+    searching = false;
+}
+void Thread::ensure_network_replicated() { worker->ensure_network_replicated(); }
+void Thread::idle_loop() {}
+#else
 // Constructor launches the thread and waits until it goes to sleep
 // in idle_loop(). Note that 'searching' and 'exit' should be already set.
 Thread::Thread(Search::SharedState&                    sharedState,
@@ -136,6 +172,8 @@ void Thread::idle_loop() {
     }
 }
 
+#endif
+
 Search::SearchManager* ThreadPool::main_manager() { return main_thread()->worker->main_manager(); }
 
 uint64_t ThreadPool::nodes_searched() const { return accumulate(&Search::Worker::nodes); }
diff --git a/src/thread.h b/src/thread.h
index f97e2b3..747fc8c 100644
--- a/src/thread.h
+++ b/src/thread.h
@@ -104,7 +104,9 @@ class Thread {
     std::condition_variable   cv;
     size_t                    idx, idxInNuma, totalNuma, nthreads;
     bool                      exit = false, searching = true;  // Set before starting std::thread
+#ifndef SINGLE_THREAD
     NativeThread              stdThread;
+#endif
     NumaReplicatedAccessToken numaAccessToken;
 };
 
diff --git a/src/uci.cpp b/src/uci.cpp
index 9270076..1ddbd52 100644
--- a/src/uci.cpp
+++ b/src/uci.cpp
@@ -39,6 +39,10 @@
 #include "types.h"
 #include "ucioption.h"
 
+#ifdef __EMSCRIPTEN__
+    #include "emscripten/utils.h"
+#endif
+
 namespace Stockfish {
 
 constexpr auto BenchmarkCommand = "speedtest";
@@ -93,9 +97,14 @@ void UCIEngine::loop() {
 
     do
     {
+#ifdef __EMSCRIPTEN__
+        // WebAssembly: wait (Asyncify) for the next command posted from JavaScript
+        emscripten_utils_getline(cmd);
+#else
         if (cli.argc == 1
             && !getline(std::cin, cmd))  // Wait for an input or an end-of-file (EOF) indication
             cmd = "quit";
+#endif
 
         std::istringstream is(cmd);
 
```
