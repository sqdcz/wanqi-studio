# 五子棋引擎的许可证

本目录是小葵花下棋的五子棋引擎。

## Rapfi（GPL-3.0）

`rapfi.js`、`rapfi.wasm`、`rapfi-nosimd.js`、`rapfi-nosimd.wasm` 由 **Rapfi** 0.44.01 编译而来。

- 上游：https://github.com/dhbloo/rapfi ，提交 `1387d11312190ec66665d361ff07a7c70221b78a`。
- 版权：Copyright (C) 2022- Rapfi developers。
- 许可证：GNU General Public License v3.0（全文：https://www.gnu.org/licenses/gpl-3.0.txt ）。

Rapfi 是自由软件：你可以按照自由软件基金会发布的 GNU 通用公共许可证第 3 版（或任何更新的版本）再分发和修改它。发布它是希望它有用，但**不提供任何担保**，甚至不提供适销性或特定用途适用性的默示担保。

我们对 Rapfi 的修改和完整的编译方法在同目录的 `SOURCE.md` 里（补丁全文、编译命令），按 GPL-3.0 提供。`gomoku-worker.js` 是调用引擎的界面代码，通过 Gomocup 文本协议和引擎通信。

## 网络（CC0）

`freestyle.net.data`、`renju-black.net.data`、`renju-white.net.data` 和 `model210901.data` 来自 rapfi-networks（https://github.com/dhbloo/rapfi-networks ，CC0 1.0 公有领域）。

- 三个 `.net.data` 是 xz 压缩的 mix9svq 网络，棋形表按 k-means 精简过，做法见 `SOURCE.md`。
- `config.data` 是 Rapfi 的 `config.toml`。

## xz-embedded（0BSD）

`unxz.wasm` 用来在页面里解开网络文件，由 xz-embedded（https://github.com/tukaani-project/xz-embedded ）编译。

- 许可证：BSD Zero Clause License（0BSD）。
- 原文：Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
