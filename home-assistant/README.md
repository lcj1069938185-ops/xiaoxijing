# Home Assistant 中控接入

## 先发现家庭，再授权小栖

1. 在 HA 中接入设备，整理楼层、区域、名称、场景、脚本和自动化。在个人资料的安全页面生成专用账户的长期访问令牌。用可信网络，跨网络连接使用 HTTPS。
2. 将项目根目录的 .env.example 复制为 .env。只填 HA_URL、HA_TOKEN，保持 HA_WRITE=false。HA_URL 只填 HA 根地址。重启 Node 服务。
3. 从小栖右上角「我的家 → Home Assistant」打开中控。预设、实体、实时动态、服务四个入口可以查名称和实体 ID。区域优先采用实体设置，其次使用所属设备的区域。部分注册表和订阅在旧版或低权限账户下可能不可用，界面会提示。此阶段不授权模型控制。
4. 在 .env 中按需填写下列 JSON 映射，每项独立，使用实际实体 ID。检查每个脚本的全部联动范围，再决定是否设置 HA_WRITE=true。重启生效。不要映射门锁、车库门、安防或危险设备，也要排除间接操作它们的脚本。
5. 打开 HA 预设页执行已授权场景，或输入“执行家庭影院”（用真实场景名替换）。HA 接收请求后，从实体状态和 HA 执行跟踪确认结果。执行自动化会保留原有条件，关闭的自动化不可执行。场景提交与实际动作完成分开报告。

| .env 设置 | 用途 |
|---|---|
| HA_ENTITIES | 设备控制卡片及允许进入模型的设备。支持 light 客厅主灯、lamp 卧室床头灯、shade 卧室窗帘、curtain 客厅窗帘、ac 客厅空调、fan 书房净化器、tv 客厅电视 |
| HA_SENSORS | temperature 客厅摄氏温度、pm25 书房颗粒物、lux 卧室照度、sleep 睡眠二值传感器。只配置存在且单位匹配的项 |
| HA_PRESETS | 预设别名映射到 scene、script 或 automation。home、away、movie、sleep 对应内置中文表达，其他小写别名可用“执行＋预设名称”调用 |
| HA_WRITE | 默认关闭，真实家庭的设备或预设写入总开关。AI 控制另受页面中的权限限制 |

服务使用 [WebSocket API](https://developers.home-assistant.io/docs/api/websocket/) 发现实体、服务和注册表，订阅状态变化与注册表更新。指定设备或传感器变化后重新读取实际值并推送给页面。设置传感器时另有 30 秒后台检查。页面每 15 秒刷新，不要求持续打开才能运行已授权的睡眠遮光。服务必须保持运行。完整实体目录和最近 30 条变化仅用于本机中控页，应用不会主动把这些目录传给模型。

[REST API](https://developers.home-assistant.io/docs/api/rest/) 用于服务调用和状态回读。此令牌的权限独立于 Assist 暴露列表。对话和外部 AI 通过本机 /mcp 访问受限工具。若要比较 HA 原生 [MCP Server](https://www.home-assistant.io/integrations/mcp_server/)，启用对应集成后可执行 `node --env-file=.env server/probe.mjs` 只读列出工具。原生 MCP 不参与此处的设备映射。

## 无硬件验证

本目录的 qijing_lab.yaml 是一个独立 [HA Package](https://www.home-assistant.io/docs/configuration/packages/)，只使用 qijing 前缀的虚拟助手和 [模板实体](https://www.home-assistant.io/integrations/template/)。建议在测试实例中使用。已做 YAML 语法检查，尚未在真实 HA 中加载。

1. 将 qijing_lab.yaml 放进 HA 配置目录下的 packages 文件夹。按以下方式合并到现有 configuration.yaml 的 homeassistant 节点，已有 packages 配置时沿用现有组织方式，不要重复定义。

```yaml
homeassistant:
  packages: !include_dir_named packages
```

2. 在 HA 中检查配置后重启。核对各实体 ID 与 lab.env.example。已有同名实体或改名可能使 ID 不同。将这个示例作为项目的 .env，填入地址与令牌。先只读检查，再对核实过的实验实体开放写入。
3. 在 HA 将 input_number.qijing_pm 调至 86。小栖应建议开启净化器，确认后查看 input_number.qijing_fan_percent 是否变为 67。虚拟净化器用三档近似百分比。
4. 运行“清晨强光测试”。睡眠开启、卧室照度达到 1250 lx 后，小栖应建议合上卧室窗帘。选择“以后自动遮光”，执行“恢复测试家庭”，确认读数恢复，再执行清晨测试。检查 input_boolean.qijing_open。实验窗帘只支持开关。
5. 运行“我要看电影”，检查 input_boolean.qijing_movie。执行清晨脚本后，HA 原生自动化应退出观影。温度场景可在内置模拟家庭中测试，本包未提供虚拟温控器。

原型的 PM2.5、温度、照度阈值仅用于体验，由 server/agent.mjs 管理。温控动作沿用空调当前模式，不能保证自动切换制热。睡眠值来自显式传感器，摄像头不推断睡眠。只有睡眠遮光可单独授权自动执行。更换 HA 地址、睡眠或照度传感器、卧室窗帘后需重新授权。
