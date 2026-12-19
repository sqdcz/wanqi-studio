# 五子棋引擎的编译（work in progress，2026-11-30）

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
