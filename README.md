# 栖境 · 小栖家庭 Agent

[Home Assistant 接入与验证](home-assistant/README.md) · [技术方案对比](架构研究.md)

## 体验

本机打开 http://127.0.0.1:5173 ，服务未启动时双击「启动栖境.cmd」或运行 `node server/index.mjs`。换电脑后使用 Node.js 22.13+，先执行 `npm ci`、`npm run build`，再执行 `npm start`。无需模型密钥即可使用模拟环境。

- 主页全屏显示实时 Canvas 光场和点阵颜文字。点脸切换表情，移动鼠标让视线跟随。右上角可以开关朗读、查看对话调用记录和进入「我的家」。
- 「情境体验」可切换书房空气变差、客厅降温和睡眠时强光。每次载入会重置该情境的模拟设备初始状态。点击建议或输入“好”“先不了”。拒绝后，同一情境持续期间不会再次提醒。只有睡眠遮光可选择“以后自动遮光”，可从「小栖的记忆」撤销。
- 说“家里怎么样”“我要看电影”“空调调到 26 度”“再调低 1 度”“记住我喜欢 25 度”。连续三次通过本应用或 MCP 主动设置同一新温度，会询问是否记住。用户确认后才改偏好。模拟家庭回家场景使用偏好，真实 HA 场景由 HA 自己定义。
- 「我的家 → 家庭中控」保留设备卡片与场景，左上角返回小栖。AI 上下文可设置称呼、语气、温度、亮度及最近 8 条消息。关闭 AI 控制会停用主动服务及 MCP 写工具。手动中控不受 AI 开关影响，真实设备仍受 HA_WRITE 限制。
- 「三维空间」提供三房间示例模型，部分设备随状态更新。可本地加载小于 50 MB 的自带资源 GLB，按节点命名匹配客厅、卧室和书房。暂未做从几何推断房间、空间定位、实景重建或自定义模型设备绑定。
- 「我的家 → 视线跟随」按需加载本地 MediaPipe 模型。默认关闭，授权后只计算人脸位置，不识别身份，不上传画面。隐藏页面或进入中控会停止。浏览器语音输入使用独立的语音识别服务，音频可能由浏览器服务商处理，识别后须点击发送。

## 模型与其他入口

在 .env 中设置 `LLM_BASE_URL`（如 http://127.0.0.1:11434/v1）、`LLM_MODEL`、可选 `LLM_API_KEY` 并重启。模型需要支持 Chat Completions 的 tools、tool_calls 与 tool 角色。未配置时使用离线中文规则，无法开放式推理。远程模型可以看到当前请求、偏好、指定设备和传感器、授权预设、工具回执与可选短期历史。完整 HA 注册表只在本机中控查看。

供同机 MCP 客户端使用的 Streamable HTTP 地址是 http://127.0.0.1:5173/mcp 。可用工具为 get_home、set_device、run_scene，实际列表取决于配置。Codex、WorkBuddy 属于外部客户端接入方向，尚未在这两个客户端实测。未接入 QQ、微信消息收发或原生手机应用。网页支持窄屏，服务仅绑定本机，不提供局域网远程登录。

## 数据与测试

服务限可信单用户本机。无独立账号认证，其他本机进程也能调用，请勿映射到公网。页面刷新清空对话，.data/home.json 保存当前家庭偏好、模拟设备、传感器、学习记录、授权及最近 100 条操作记录。清除学习记录不会清空操作记录、显式设定的偏好或对话。

运行 `npm test` 检查 MCP、上下文、主动服务和 HA 协议。另可使用安装了 Playwright 与 Chromium 的 Python 运行 `python tests/browser.py`。浏览器测试使用临时模拟服务与虚拟摄像头。

视线检测使用 [MediaPipe Face Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector) 与 [BlazeFace short range 模型](https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite)。
