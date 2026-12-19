# 本地棋类引擎与模型

这些文件由小葵花下棋发布到 npm。仅选取各包单线程 SIMD 与普通 WASM 构建、必要模型、授权及源码说明，保留原始二进制。各包 README 中有原发布文件的 SHA-256。连珠使用同版 Rapfi 的 renju-black 与 renju-white 权重，未使用的多线程、解题器和题库文件不随附。运行期间无需请求 npm 或其它外站。

| 引擎与版本 | 原始 npm 发行包 | 源码、补丁与许可证 |
|---|---|---|
| Rapfi 0.44.01，自由五子棋，精简 mix9svq | [xiaokuihua-engine-gomoku 1.0.2](https://www.npmjs.com/package/xiaokuihua-engine-gomoku/v/1.0.2) | [上游源码](https://github.com/dhbloo/rapfi/tree/1387d11312190ec66665d361ff07a7c70221b78a) · [构建与补丁](gomoku/SOURCE.md) · [GPLv3、CC0 及 0BSD](gomoku/LICENSE.md) |
| 葵花鱼，基于 Pikafish 2026-09-06 修改，配 Fairy-Stockfish 象棋网络 | [xiaokuihua-engine-xiangqi 1.0.1](https://www.npmjs.com/package/xiaokuihua-engine-xiangqi/v/1.0.1) | [上游源码](https://github.com/official-pikafish/Pikafish/tree/4c17cee11f888ae1d48a9494f2e2239f019f0a1f) · [构建与补丁](xiangqi/SOURCE.md) · [GPLv3](xiangqi/COPYING.md) · [网络](xiangqi/NNUE-LICENSE.md) |
| Stockfish 18 Lite，仅用小网络 | [xiaokuihua-engine-chess 1.0.0](https://www.npmjs.com/package/xiaokuihua-engine-chess/v/1.0.0) | [上游源码](https://github.com/official-stockfish/Stockfish/tree/sf_18) · [构建与补丁](chess/SOURCE.md) · [作者](chess/AUTHORS.md) · [GPLv3](chess/COPYING.md) |
| KataGo 1.15.3，Eigen CPU，g170e 10b | [xiaokuihua-engine-go 1.0.0](https://www.npmjs.com/package/xiaokuihua-engine-go/v/1.0.0) | [上游源码](https://github.com/lightvector/KataGo/tree/v1.15.3) · [许可与修改记录](go/LICENSE.md) · [第三方声明](go/source/THIRD-PARTY-NOTICES.txt) |

本目录中的 worker.js 按 [GNU GPL v3 或更新版本](chess/COPYING.md) 提供。软件按原样提供，不作任何担保。再次发布时请保留版权、许可证、修改记录和对应版本源码的下载方式，并确保持续提供对应源码、适配代码及所需构建材料。
