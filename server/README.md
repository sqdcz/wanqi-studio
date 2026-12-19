# 可选的本机分析服务

使用 Node.js 22，无需 npm 安装。请在此目录执行以下命令。

```powershell
Copy-Item config.example.json config.json
```

修改配置中的绝对路径，仅保留已安装的棋种。Rapfi 的配置和权重放在其程序目录，KataGo 使用 analysis 模式的配置文件。Stockfish 使用内置网络，也可像皮卡鱼一样配置 EvalFile。只使用可信本机引擎。origins 填网页地址的协议、主机和端口，不带路径及末尾斜杠。

```powershell
node test.mjs
node service.mjs
```

网页填写 `http://127.0.0.1:8787/analyze`，按 Ctrl+C 关闭。仅限同机网页，手机上的回环地址指向手机自身。无身份认证，请勿暴露到公网。测试使用模拟引擎，不需要模型。

仅 POST 棋局 JSON，禁止上传照片。一次计算启动一个进程，首次加载模型耗时另计。按当前局面分析，不重放 history，无法还原重复局面、围棋劫争。围棋为中国规则贴 7.5 目，停一手为 -1，思考时长为近似预算。五子棋为自由规则。国际象棋请提供包含易位和吃过路兵信息的完整 FEN。评估值采用各引擎原始视角。
