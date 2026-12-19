# 国际象棋引擎（Stockfish 18 lite，2026-12-03）

源码、修改和许可证见 `public/engine-chess/SOURCE.md`。这里放补丁 `stockfish18-lite.patch` 和编译脚本 `build-wasm.sh`（打完补丁后在 Stockfish 的 `src/` 里运行）。

- `./build-wasm.sh simd` → `stockfish.js` / `stockfish.wasm`
- `LEGACY_WASM=../engine-src/legacy-wasm.sh ./build-wasm.sh nosimd` → `stockfish-nosimd.*`
- 网络：`nn-37f18f62d772.nnue` 用 `gzip -9 -n` 压成 `chess-net.data`。

Emscripten 7.0.1，和葵花鱼同一套编译选项：单线程、Asyncify、`-msimd128` 加 SSE4.1 指令映射。
