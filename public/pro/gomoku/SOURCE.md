# 五子棋引擎的源代码和编译方法

本页给出本目录引擎文件的完整对应源代码：上游源码、我们的补丁和编译命令。许可证见 `LICENSE.md`。

`public/engine-gomoku/` 里的文件怎么来的：

- `rapfi.js` / `rapfi.wasm`（带 WebAssembly SIMD）和 `rapfi-nosimd.js` / `rapfi-nosimd.wasm`：Rapfi 0.44.01，提交 `1387d11312190ec66665d361ff07a7c70221b78a`（https://github.com/dhbloo/rapfi ，GPL-3.0），打上 `rapfi-wasm.patch`（引擎文件由页面写进 MEMFS、不预打包网络；导出 `FS`、精确节点数 `rapfiNodes()`；无 SIMD 版不编 mix10），Emscripten 7.0.1：
  ```bash
  emcmake cmake -S Rapfi -B build-simd -DCMAKE_BUILD_TYPE=Release -DNO_MULTI_THREADING=ON -DNO_COMMAND_MODULES=ON -DUSE_SSE=OFF -DUSE_AVX2=OFF -DUSE_AVX512=OFF -DUSE_BMI2=OFF -DUSE_VNNI=OFF -DUSE_WASM_SIMD=ON -DUSE_WASM_SIMD_RELAXED=OFF
  cmake --build build-simd -j4
  ```
  无 SIMD 版把 `USE_WASM_SIMD` 改成 OFF。编出来的两个 `.wasm` 和 Codex 在用户电脑上编的逐字节相同（sha256 前缀 `a279b403…`、`d614f031…`）。
- `unxz.wasm`：`unxz.c` + xz-embedded（0BSD，https://github.com/tukaani-project/xz-embedded ）的 `xz_crc32.c xz_crc64.c xz_dec_stream.c xz_dec_lzma2.c`：
  ```bash
  emcc unxz.c $L/xz_crc32.c $L/xz_crc64.c $L/xz_dec_stream.c $L/xz_dec_lzma2.c -I$XZ/userspace -I$XZ/linux/include/linux -DXZ_USE_CRC64 -Os --no-entry -sSTANDALONE_WASM=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=16777216 -Wl,--export=malloc -Wl,--export=free -Wl,--export=unpack -o unxz.wasm
  ```
- `freestyle.net.data`、`renju-black.net.data`、`renju-white.net.data`（xz 文件，用 `.data` 后缀是因为 Toy 只发布固定几种后缀的文件）：rapfi-networks（CC0）提交 `7eeb19b` 的三套 mix9svq 网络，每张棋形表按 `shape_mass` 加权 k-means 聚成 8192 条（6 轮，`scripts/gomoku-bench/compact/cluster.py` 的做法，误差逐轮和 Codex 的报告一致），原始文件用 `xz -9e`（CRC64）压缩；页面解开后包成 LZ4 的不压缩块交给 Rapfi。原始文件 sha256：无禁手 `3b34ee41…`、连珠黑 `e0f33795…`、连珠白 `eef5ee70…`。
- `config.data`：Rapfi 的 `config.toml`（用户精简包里经过对局测试的配置，网络文件名改成页面写进 MEMFS 的 `freestyle.bin.lz4` 等）；`model210901.data`：rapfi-networks 的 `classical/model210901.bin`。页面把它们以原名写进 MEMFS。

棋力依据：每步 25,000 节点（中端手机约 1 秒）聚类版对原版两种规则各 432 盘，−4.8 / −4.8 分（`GOMOKU_PLAN.md`）。


## 网络的精简方法

rapfi-networks 提交 `7eeb19b` 的三套 mix9svq 网络（无禁手、连珠黑、连珠白），每张棋形特征表都单独精简：

- 按每个棋形在棋谱里出现的频率（`shape_mass`）加权，用 k-means 聚成 8192 条代表向量，迭代 6 轮；
- 每个棋形改成指向它所属的代表向量；
- 网络的其余部分不变。

精简后用 `xz -9e`（CRC64）压缩。每步 25,000 节点时，精简版对原版两种规则各下 432 盘，结果都是 −4.8 分（等级分）。

## Rapfi 补丁（rapfi-wasm.patch）

```diff
diff --git a/Rapfi/CMakeLists.txt b/Rapfi/CMakeLists.txt
index 7661be3..c87eabf 100644
--- a/Rapfi/CMakeLists.txt
+++ b/Rapfi/CMakeLists.txt
@@ -325,6 +325,11 @@ set(HEADERS
     config.h
 )
 
+if(EMSCRIPTEN AND NOT USE_WASM_SIMD)
+    list(REMOVE_ITEM CORE_SOURCES eval/mix10nnue.cpp)
+    add_compile_definitions(NO_MIX10)
+endif()
+
 add_executable(rapfi
     ${CORE_SOURCES}
     $<$<NOT:$<BOOL:${NO_COMMAND_MODULES}>>:${MODULE_SOURCES}>
@@ -368,24 +373,18 @@ if(EMSCRIPTEN)
         "-fexceptions "
         "-flto "
         "--pre-js ${CMAKE_SOURCE_DIR}/emscripten/preamble.js "
-        "--closure=1 "
+        "-sENVIRONMENT=web,worker,node "
         "-s MODULARIZE=1 "
         "-s EXPORT_NAME=Rapfi "
         "-s EXPORTED_FUNCTIONS=\"['_main','_gomocupLoopOnce','_emscripten_force_exit']\" "
-        "-s EXPORTED_RUNTIME_METHODS=\"['cwrap']\" "
+        "-s EXPORTED_RUNTIME_METHODS=\"['cwrap','FS','HEAPU8']\" "
         "-s EXIT_RUNTIME=1 "
         "-s ALLOW_MEMORY_GROWTH=1 "
         "-s IMPORTED_MEMORY=1 "
         "-s STACK_SIZE=2MB "
     )
 
-    # get the list of files to preload
-    file(READ ${NETWORKS_DIR}/wasm_preloads.txt PRELOADS)
-    string(REGEX REPLACE "\n" ";" PRELOADS "${PRELOADS}")
-    foreach(PRELOAD ${PRELOADS})
-        message(STATUS "Preloading: ${NETWORKS_DIR}/${PRELOAD}")
-		string(CONCAT EMCC_FLAGS ${EMCC_FLAGS} "--preload-file \"${NETWORKS_DIR}/${PRELOAD}\" ")
-    endforeach()
+    # The host preloads the selected evaluator files into MEMFS before main().
 
     set(WASM_OUTPUT_NAME "rapfi")
     if(NO_MULTI_THREADING)
diff --git a/Rapfi/command/gomocup.cpp b/Rapfi/command/gomocup.cpp
index bfa92cc..3766ea9 100644
--- a/Rapfi/command/gomocup.cpp
+++ b/Rapfi/command/gomocup.cpp
@@ -931,6 +931,11 @@ static uint32_t loop_ready = 0;  // count variable for atomic wait
     #endif
 
 /// Entry point of one gomocup protocol iter for WASM build
+extern "C" EMSCRIPTEN_KEEPALIVE double rapfiNodes()
+{
+    return static_cast<double>(Search::Engine.nodesSearched());
+}
+
 extern "C" void gomocupLoopOnce()
 {
     #ifdef MULTI_THREADING
diff --git a/Rapfi/eval/evalconfig.cpp b/Rapfi/eval/evalconfig.cpp
index 1f0baee..9e12ab5 100644
--- a/Rapfi/eval/evalconfig.cpp
+++ b/Rapfi/eval/evalconfig.cpp
@@ -130,6 +130,7 @@ EvaluatorMakerFunc makeEvaluatorMaker(EvaluatorWeightsConfig cfg, PathResolver r
             },
             true);
     }
+#ifndef NO_MIX10
     else if (cfg.type == "mix10") {
         return wrapEvaluatorMaker(
             std::move(cfg),
@@ -147,6 +148,7 @@ EvaluatorMakerFunc makeEvaluatorMaker(EvaluatorWeightsConfig cfg, PathResolver r
             },
             true);
     }
+#endif
 #ifdef USE_ORT_EVALUATOR
     else if (cfg.type == "ort") {
         std::string deviceName = cfg.ortDevice;
diff --git a/Rapfi/search/searchoutput.h b/Rapfi/search/searchoutput.h
index a11d802..1a02359 100644
--- a/Rapfi/search/searchoutput.h
+++ b/Rapfi/search/searchoutput.h
@@ -18,6 +18,8 @@
 
 #pragma once
 
+#include <vector>
+
 #include "../core/pos.h"
 #include "../core/types.h"
 
```

## unxz.c

```c
/* SPDX-License-Identifier: 0BSD */
/* Single-call xz decoder for the gomoku engine worker (xz-embedded).
 * Returns the number of bytes written, or a negative error code. */
#include <stdint.h>
#include "xz.h"

int unpack(const uint8_t *input, unsigned input_size, uint8_t *output, unsigned output_capacity)
{
    struct xz_buf buf = {input, 0, input_size, output, 0, output_capacity};
    xz_crc32_init();
    xz_crc64_init();
    struct xz_dec *decoder = xz_dec_init(XZ_SINGLE, 0);
    if (!decoder)
        return -1;
    enum xz_ret ret = xz_dec_run(decoder, &buf);
    xz_dec_end(decoder);
    if (ret != XZ_STREAM_END || buf.in_pos != input_size)
        return -2 - (int)ret;
    return (int)buf.out_pos;
}
```

## 多线程版（`rapfi-mt.js` / `rapfi-mt.wasm`，单机版用，2026-12-03）

同一份源码（Rapfi 提交 1387d11 + rapfi-wasm.patch）用 Rapfi 自己的多线程 CMake 配置编译（`-DNO_MULTI_THREADING=OFF`，其余选项同上，Emscripten 7.0.1），输出 `rapfi-multi-simd128.*` 改名为 `rapfi-mt.*`；胶水 JS 把 `var pthreadMainJs=_scriptName` 改成 `var pthreadMainJs=Module["pthreadMainJs"]||_scriptName`。说明见网页项目的 `engine-src/mt/BUILD.md`。


## 杀棋证明（`renju-proof.wasm` / `proof-worker.js`，2026-12-04）

连珠规则的杀棋求解器，源码 `scripts/gomoku/trees/proof/solver.cpp`（复用 `scripts/gomoku/puzzles/position.hpp` 的棋形表；作者说明在 `scripts/gomoku/trees/proof/certificate.md`），用 Emscripten 7.0.1 编译：

```bash
em++ -std=c++17 -O3 scripts/gomoku/trees/proof/solver.cpp --no-entry -sSTANDALONE_WASM=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sSTACK_SIZE=1048576 \
  -Wl,--export=proof_board -Wl,--export=proof_data -Wl,--export=proof_size -Wl,--export=proof_nodes -Wl,--export=proof_first \
  -Wl,--export=proof_plies -Wl,--export=proof_solve -Wl,--export=proof_bans -Wl,--export=malloc -Wl,--export=free \
  -o public/engine-gomoku/renju-proof.wasm
```

`proof-worker.js` 在网页的 worker 里加载它，`src/gomoku/proof.ts` 调用。和 Rapfi 无关，是本项目自己的代码。

2026-12-11 用同一命令、同一版 Emscripten 重新编译（sha256 `f6ba84ed…`）：`position.hpp` 的 `legal()` 改成和 `src/gomoku/rules.ts` 一样按 RIF 第 3 条判活三，补成活四的那一点如果同时连成五，就不算三。改之前的源码用这一版 Emscripten 重编，和原来的文件（`ec534475…`）逐字节相同。
