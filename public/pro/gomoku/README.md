# xiaokuihua-engine-gomoku

Rapfi 五子棋引擎：小葵花下棋网页版（https://www.kuihuaqi.cn ）从 npm 的公共 CDN 加载这些文件（npmmirror、jsDelivr、unpkg），网页在下载后逐个核对 SHA-256。文件和小葵花下棋单机版用的完全相同。

Rapfi 0.44.01 compiled to WebAssembly (single-threaded with and without SIMD, multi-threaded), compact mix9svq networks derived from the CC0 rapfi-networks, an xz decoder and a renju threat-space prover.

许可证和对应源码：`LICENSE.md`、`SOURCE.md`，编译脚本和补丁在 `source/`（来自小葵花下棋仓库的 `xiangqi-web/engine-src/`）。按 GNU GPL 第 3 版（或更新的版本）发布，不提供任何担保。

## 文件

| 文件 | 大小 | SHA-256 |
|---|---|---|
| `config.data` | 6.2 KB | `52a45f9845d5ea26c9243ad79cbe5ab6b39e6fe22d0c0861e4476839c05aa83b` |
| `freestyle.net.data` | 1.49 MB | `703a71814613a68b7618ce34e8abfb8cbeb5fdd09a1e030f1316c1cd09d9e6ae` |
| `model210901.data` | 25.3 KB | `b3425ab5dbb73b25aad6f1c816e4700438c1fca265bf7a9c42aa3c2c006444af` |
| `rapfi-mt.js` | 93.9 KB | `526573b143bb58ddaf2f5d9314bd5270c8fdc804d1aa72142aa97198db832db2` |
| `rapfi-mt.wasm` | 1.17 MB | `855bfdc7558e63c9cb2b73c8770000884da8090e5d2276a3bfa7fd1e06df3bdf` |
| `rapfi-nosimd.js` | 74.4 KB | `4fea23d393be5f0d8a1dc008842f7fd2ab5f9d22e57396305458d346febf8dec` |
| `rapfi-nosimd.wasm` | 1.12 MB | `d614f0319f16fe3aedbd81f66601980e084706ecb0ac49af5b15544f055b874b` |
| `rapfi.js` | 74.4 KB | `aeb3d62d2c77923852b56aa5411ca918e3c1cf1970afd3d7d962e577ec74e949` |
| `rapfi.wasm` | 1.20 MB | `a279b403b7c981801eaa2abe02f4de4174bc21927c3d9417d35ad87042e3ee48` |
| `renju-black.net.data` | 1.53 MB | `010e009aec58c68c0a591bfe0b193e7809287c2cc829890ab4ea37bd9e4a40ba` |
| `renju-proof.wasm` | 22.6 KB | `f6ba84ed6ce457f06a90a098bd36ee6e4b5ac5bc243582ed11446c077b559d80` |
| `renju-white.net.data` | 1.55 MB | `cce760eb0f3956935b564751179219670ed88678c5c94f36e15ebd71cb7e07dd` |
| `unxz.wasm` | 15.8 KB | `c850ce4a2df7a85cc76d18c5e6763c8eb8f31cc252d6a4d6e001300b9c576e27` |
| `gomoku33-logic.js` | 16.87 MB | `254d4c0793fa561438040c3abe03ae15da1012af53ee48a2c4b4e5e92344de87` |

合计 25.23 MB。
