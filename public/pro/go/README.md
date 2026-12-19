# xiaokuihua-engine-go

KataGo 围棋引擎：小葵花下棋网页版（https://www.kuihuaqi.cn ）从 npm 的公共 CDN 加载这些文件（npmmirror、jsDelivr、unpkg），网页在下载后逐个核对 SHA-256。文件和小葵花下棋单机版用的完全相同。

KataGo v1.15.3 (Eigen CPU backend) compiled to WebAssembly: single-threaded with and without SIMD, and multi-threaded (pthreads); the CC0 network g170e-b10c128-s1141046784-d204142634 (the official .bin.gz, unchanged).

许可证和对应源码：`LICENSE.md`，编译脚本和补丁在 `source/`（来自小葵花下棋仓库的 `xiangqi-web/engine-src/`）。

## 文件

| 文件 | 大小 | SHA-256 |
|---|---|---|
| `go-net.data` | 10.62 MB | `1a8e05a4ea3fca20dab79410cbb566c760767fcdd2fa0b701cfe259a84cc8b04` |
| `katago-mt.js` | 93.1 KB | `5b2d898bc6b0836ece049e46395ab97af8f1f601b1202a4ef90758f5618d26c2` |
| `katago-mt.wasm` | 1.09 MB | `58a4687c8c32163fb37978a9599d07f11d279428cac34b346b5cacb74c884aff` |
| `katago-nosimd.js` | 80.4 KB | `29abf55b6fc099cbc49b53584ce5006fa2a831c4900aae371348b954ee7d51de` |
| `katago-nosimd.wasm` | 1.02 MB | `0a163b2917e88e286f03c066ba51108bfc26fdce6439f9a9dcbe6f8f73453e94` |
| `katago.js` | 74.3 KB | `960bcf5f4fab1392fb5c0fc4533bfcd1a1463d6206ad3a21afbfd46095819acf` |
| `katago.wasm` | 1.08 MB | `dc92b0dc36bbeb53ee68131811a6a07cecb59e4144d1dc51603190234900dfab` |

合计 14.05 MB。
