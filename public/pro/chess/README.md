# xiaokuihua-engine-chess

Stockfish 18 lite 国际象棋引擎：小葵花下棋网页版（https://www.kuihuaqi.cn ）从 npm 的公共 CDN 加载这些文件（npmmirror、jsDelivr、unpkg），网页在下载后逐个核对 SHA-256。文件和小葵花下棋单机版用的完全相同。

Stockfish 18 built with its small network only, compiled to single-threaded WebAssembly (with and without SIMD); the network nn-37f18f62d772 (gzip).

许可证和对应源码：`AUTHORS.md`、`COPYING.md`、`SOURCE.md`，编译脚本和补丁在 `source/`（来自小葵花下棋仓库的 `xiangqi-web/engine-src/`）。按 GNU GPL 第 3 版（或更新的版本）发布，不提供任何担保。

## 文件

| 文件 | 大小 | SHA-256 |
|---|---|---|
| `chess-net.data` | 2.74 MB | `b7f52008001cc74d289590ebf3522ea0165d7efbdaf6f116d921877a217a4281` |
| `stockfish-nosimd.js` | 71.7 KB | `a57a405e79962b8c260ebf103701e61519ae35c37152f00a63af651b174d0ba6` |
| `stockfish-nosimd.wasm` | 516.9 KB | `9f2e6bfcb1880428ab82c2ac9c4dc17140224c31900c93dfd08f764c13ec9a23` |
| `stockfish.js` | 66.8 KB | `4885e7bba29ebecbe8c5510f1e3be6228094982d7552d1da7bb3b2f8521f65fe` |
| `stockfish.wasm` | 536.0 KB | `a09f03b7ed841b1e773ad3d9ec56be20266ca8870cdcff53d91a53ffc1a06556` |

合计 3.91 MB。
