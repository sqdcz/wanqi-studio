# 自托管说明

普通本地版只需 Node.js 22。以下配置用于需要公网对弈或自托管模型的进阶部署。所有示例域名均需换成自己的 HTTPS 域名。不要把登录凭据、生产配置、访问码或玩家数据放进仓库或 Web 根目录。

## 服务划分

| 组件 | 用途 |
| --- | --- |
| `dist` | 构建后的网页、Worker、WASM 和按棋种加载的网络 |
| `server/arena.mjs` | 网页、房间、观战、计时与结算 |
| `server/compute.mjs` | 有并发上限的服务端工作线程，复用相同 WASM 适配器 |
| `server/public-room.mjs` | 公共网页与 Toy 访客，校验业务状态、发放限时服务权限 |
| `server/private.mjs` | 私有站点入口和个人加密存档 |
| `server/assist.mjs` | 通过 Unix 套接字与本机模型进程通信 |

## 构建与启动

在项目根目录运行 `npm ci`、`npm run build`，再运行 `python deploy/pack.py` 可生成只含必要运行文件的 `.release/runtime.tar.gz`。Node 服务需要其中的 `server/runtime` 模块。Windows 可直接用 `start-local.cmd`。Docker Compose 示例默认只监听主机回环地址。

Linux 示例以 `/opt/wanqi/current` 为工作目录，`/opt/wanqi/runtime/node` 为 Node.js 22 可执行文件。给服务创建独立的低权限用户。公共大厅与私有站点必须各自使用不同的端口、环境文件和玩家数据目录。目录只允许对应服务进程读写。线上替换运行文件前应备份当前版本和代理配置。重启对战进程会结束进行中的房间。

- `public.example.env` 对应 `wanqi-public.service`。`WANQI_PUBLIC=1` 开启公共大厅。系统生成昵称，列表和房间独立于私有实例。按需调整可用并发与计算预算。
- `site.example.env` 对应 `wanqi.service`。私有部署需在服务器本地生成一串足够长的随机访问码，`WANQI_ACCESS_FILE` 指向只存小写 SHA-256 摘要的文件。不要把原始访问码、真实域名配置或 Web 会话文件放入仓库。可选加密存档以各自的同步码区分，同步码遗失后无法恢复。
- `wanqi-publish.conf` 可包含在已配置证书的 Nginx TLS server 中。默认将 `/wanqi/` 转发到公共服务，`/wanqi-owner/` 转发到私有服务。仅使用其中一项时移除另一项路径。确保路径未被已有站点使用，先运行 `nginx -t`。外部只需开放 HTTPS。
- `WANQI_ORIGIN` 为本站的精确来源，示例为 `https://your-domain.example`。`ARENA_ORIGINS` 只列出获准的前端 Origin，不带路径。请勿用通配符。公网反向代理负责填写真实请求来源地址。

## 可选语音和模型

如果没有安装对应服务，删去两个套接字变量。无需任何外部服务密钥即可运行本机棋盘、对战和基础推演。

- 语音进程位于 `server/voice-service.py`，示例服务文件为 `wanqi-voice.service`。在它的工作目录下创建 Python 3.10 独立环境，使用 sherpa-onnx 2.0.4、numpy 1.26.4、lameenc 1.9.0，按需调整 Python 路径。将 [sherpa-onnx 中文模型](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/vits.html) 的 `vits-melo-tts-zh_en` 解压至 `model`，保留许可、模型、字典和数字规则文件。运行 `voice-service.py --test` 可自行检查生成时长。
- 问答可用 [llama.cpp](https://github.com/ggml-org/llama.cpp) 的 llama-server 配合 [Qwen3 1.7B GGUF](https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF) 的 Q4_K_M 文件。示例配置见 `wanqi-coach.service`。模型放在工作目录下并命名为 `model.gguf`。
- 两个模型均仅面向本机应用套接字。衡量实际峰值内存和并发需求后再开放服务，避免将模型端点直接暴露到公网。

## Toy 配置

构建前指定 `VITE_ARENA_URL` 为本人配置的加密 WebSocket 地址，例如 `wss://your-domain.example/wanqi/arena`。执行 `npx vite build --base=./ --outDir .release/toy`，随后清除临时环境变量。上传前检查 `index.html` 在包根，外部资源路径为相对路径以及无敏感信息。请使用自己的作者资料、作品 ID 和地址更新 `fan-rules.js` 与对应页面文案。该构建不含服务器。

关注、点赞、投币、收藏通过 Toy SDK 按最新投稿查询。检查失败时不会访问模型和个人云端。服务器仅接收必要的互动状态、投稿标识与时间，不接收平台登录凭证。SDK 结果没有附带可供此服务独立验签的互动凭证。这里的短期授权、频率控制与计算并发限制仅用于非付费附加功能，不能当作强身份认证。`WANQI_LAST_VIDEO_TIME` 和 `WANQI_LAST_VIDEO_BV` 可选，用于拒绝已知过旧的投稿，不会固定后续新投稿。

本地运行 `node bridge-test.mjs` 可通过模拟 SDK 核对 16 种组合、新投稿变化、匿名、缺少权限、三连操作引导和正常解锁。真实账户的最终结果以平台授权状态为准。
