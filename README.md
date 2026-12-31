# 栖境 · 小栖家庭 Agent

[交给 AI 部署](DEPLOY.md) · [Home Assistant 接入与验证](home-assistant/README.md) · [技术方案对比](架构研究.md)

## 先和小栖接一盏灯

用 Node.js 22.13 或更高版本，在仓库根目录依次执行 `npm ci`、`npm run build`、`npm start`。本机打开 http://127.0.0.1:5173 。Windows 构建后也可以双击「启动栖境.cmd」。第一次体验不需要模型、Home Assistant、真实家电或单独安装 Home Studio。

1. 第一次见面时没有设备，也没有温度读数。说“模拟接入”或点“先试试模拟灯”。
2. 小栖找到灯后，说“客厅主灯”或点一下它。说“允许控制”或“只看状态”，确认接入不会开灯。说“全部灯”可以按名字搜索，也可以随时取消。
3. 问“你接入了哪些设备”，再说“关掉客厅主灯”“主灯调到 60%”。小栖会读取操作后的状态。说“退出模拟”回到未接入状态。模拟设备只在这次体验中存在，重启会清空。
4. 换成真灯前，在自己的 Home Assistant 里先确认能开关它。和小栖说“接入我家的灯”，在单独的授权框填写地址和长期访问令牌。核实地址，优先使用 HTTPS。不要向聊天发送密钥。

目前对话每次可接入一盏在线灯，使用 Home Assistant 里的原名。重名时请核对列表中的实体 ID。允许控制会同时授权小栖和已接入该服务的 MCP 客户端。仅支持开关的灯不要调亮度。现有多设备配置仍可使用 `.env`，已配置 HA 地址和令牌时跳过首次绑定。应用层限制控制对象，令牌自身仍有对应 HA 账号的权限，建议使用专用账号。真实绑定保存在 `.data/connection.json`，包含明文令牌，请限制该目录访问。要重新绑定，先停止服务，在 HA 撤销原令牌，将该文件移出数据目录并妥善保管，再启动。部署时 `HA_WRITE=false` 会锁定真实设备为只读。

### 在聊天里补充房间和收回控制

接入后说“这盏灯在书房”，再问“灯在哪个房间”，就可以按房间叫小栖开关灯。真实绑定在本机记住这条位置，模拟退出后清空。位置只用于小栖的对话，不改动 HA 区域或推测三维坐标。

说“撤回控制权限”会立即暂停小栖和 MCP 的后续写入，手动中控保持可用。说“恢复控制”后还需在一分钟内明确确认。原本只读的绑定无法通过对话提升权限。

### 模拟怎么工作

小栖按需在本机随机端口启动独立的 Home Studio 模拟服务，用临时令牌请求 [HA REST 接口](https://developers.home-assistant.io/docs/api/rest/) 的设备状态与灯光服务，通过 [WebSocket 接口](https://developers.home-assistant.io/docs/api/websocket/) 认证、订阅变化。模拟与真实绑定共用发现、选择、授权、控制和回读代码。模拟范围是小栖到 HA 的接口，不模拟品牌账号登录、配网、物理网关或完整的 HA 系统。模拟流程不会加载真实 HA 凭据。已配置远程大模型时，模拟对话也可能发给模型。

### 声音和语音识别

说“说慢一点”“说快一点”“恢复语速”“再说一遍”“静音”或“开启语音播报”。重新朗读只播放上一条回复，不重复控制设备。开始录音会先打断朗读，离开页面会释放麦克风。没有可用语音识别时，可用手机键盘的听写功能。

默认使用浏览器的语音能力。若要换用兼容语音服务，在 `.env` 中配置独立的 `VOICE_BASE_URL`（含版本路径）和可选的 `VOICE_API_KEY`。用下面任一组合启用对应功能。

| 可选配置 | 行为 |
| --- | --- |
| `VOICE_NAME` 与 `VOICE_TTS_MODEL` | 回复文字通过 `POST /audio/speech` 合成 MP3。服务失败时回退到浏览器朗读。 |
| `VOICE_STT_MODEL` | 点麦克风开始，点方块结束。每段最长 30 秒、4 MB，通过 `POST /audio/transcriptions` 转成文字。 |

语音服务会看到需要合成的回复或主动录制的声音。请核对服务提供方和隐私设置，远端服务使用 HTTPS。真实家庭允许控制时，识别出的指令会先留在输入框，核对后再发送。独立手机演示不连接配置的语音服务。服务端使用兼容接口，部署前请确认所选服务和模型仍支持这些路径，参见[语音合成](https://developers.openai.com/api/docs/guides/text-to-speech/)和[语音识别](https://developers.openai.com/api/docs/guides/speech-to-text/)。

### 交流与手机访问

点麦克风说话，支持的浏览器会识别中文并朗读回复。允许控制真实设备时，先核对识别结果再发送。右上方可静音。声音取决于浏览器和系统语音库，识别或合成可能由浏览器服务商处理。语音不可用时可以打字。说“查看记忆”“对话记录”“看看户型”“视线跟随”可调出相应内容。户型默认是示例，尚未自动识别真实住宅。

默认只监听本机。手机访问需要在 `.env` 中设置 `PHONE_ORIGIN`、`PHONE_PASSWORD`、`TLS_CERT`、`TLS_KEY`，然后用 `npm start` 启动。使用手机信任且匹配主机名的证书，证书和私钥放在仓库之外。来源必须与手机打开的 HTTPS 地址完全一致，包含非默认端口，末尾不加斜杠。账号为 `xiaoqi`。启用后会监听所有 IPv4 网卡，仅在可信家庭网络使用，并通过防火墙限制来源。不要映射到公网。服务需保持运行，长期部署需另配系统服务。

## 模型与其他入口

在 .env 中设置 `LLM_BASE_URL`（如 http://127.0.0.1:11434/v1）、`LLM_MODEL`、可选 `LLM_API_KEY` 并重启。模型需要支持 Chat Completions 的 tools、tool_calls 与 tool 角色。未配置时使用离线中文规则，无法开放式推理。远程模型可以看到当前请求、偏好、指定设备和传感器、授权预设、工具回执与可选短期历史。完整 HA 注册表只在本机中控查看。

供同机 MCP 客户端使用的 Streamable HTTP 地址是 http://127.0.0.1:5173/mcp 。可用工具为 get_home、set_device、run_scene，实际列表取决于配置。Codex、WorkBuddy 属于外部客户端接入方向，尚未在这两个客户端实测。未接入 QQ、微信消息收发或原生手机应用。手机模式下 MCP 同样需要 HTTPS 和身份验证。

## 数据与测试

本机默认模式仅适用于可信单用户电脑，其他本机进程也能调用。页面刷新清空对话，.data/home.json 保存当前家庭偏好、模拟设备、传感器、学习记录、授权及最近 100 条操作记录。清除学习记录不会清空操作记录、显式设定的偏好或对话。

运行 `npm test` 检查 MCP、上下文、主动服务和 HA 协议。另可使用安装了 Playwright 与 Chromium 的 Python 运行 `python tests/connect_browser.py` 和 `python tests/browser.py`。浏览器测试使用临时模拟服务与虚拟摄像头。

视线检测使用 [MediaPipe Face Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector) 与 [BlazeFace short range 模型](https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite)。
