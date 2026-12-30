# 家庭仿真与小栖联调

这是本机测试家庭。106 个设备与读数实体、15 个区域及 5 个联动场景对应用户提供的户型图，家具和设备选型是设计假设。服务仿真了小栖所用的部分 Home Assistant 协议，未部署 HA Core，也不会向真实家庭转发任何指令。摄像头、门锁、烟雾和燃气等均为模拟状态，不读取视频或控制硬件。

## 启动与隔离

1. 在 home-studio 目录安装依赖并构建后执行 `node server/index.mjs`。访问 http://127.0.0.1:5180 。默认状态保存在本项目 .data/state.json。
2. 如需验证小栖，保留上级项目的原有安装与构建产物。在 home-studio 的另一个终端运行 `node server/agent-demo.mjs`，打开 http://127.0.0.1:5181 。该进程使用上级项目代码与已构建页面，独立存储在本项目 .data/agent，忽略上级 .env、家庭记忆和云模型配置，不占用原有 5173 端口。
3. 在 5181 说“我要看电影”，在 5180 查看电视、灯光与窗帘联动。然后在 5180 注入空气变差，在 5181 接受主动建议，确认 5180 书房净化器变为 67%。选择睡眠强光触发卧室遮光建议。
4. 重置测试家庭会恢复设备和传感器初值并取消当前场景。小栖测试实例的偏好和遮光授权独立保留，可在该实例的“我的家 → 小栖的记忆”清除。

两个端口均仅监听本机。可在子项目 .env 设置 PORT、AGENT_PORT、STUDIO_TOKEN，修改后重启两边。默认 studio-demo 是测试令牌，不是实际 HA 凭据。工作台接口无需登录，不应映射到公网。

## 接口速查

- GET /api/studio 返回当前设备、场景及最近一次仍有效的场景。GET /api/studio/events 持续推送完整快照。
- POST /api/studio 接收 JSON。普通控制示例为 `{"id":"light.living","value":65}`。只读传感器仅允许显式仿真注入，例如 `{"id":"sensor.study_pm25","value":86,"simulate":true}`。
- `{"scene":"movie"}` 可替换为 home、away、movie、sleep、morning。单独调节或注入会清除场景标识。
- `{"event":"air"}` 可替换为 air、cold、sun、smoke、leak、normal。每次载入重置传感器基准再设置测试条件。normal 只恢复读数，保留设备状态。`{"reset":true}` 将全部复原。
- 设备库位于 public/devices.json。灯光、窗帘、风扇使用 0 到 100，窗帘 100 表示全开。温控 16 至 30°C，设置温度自动开启对应电源。其余普通控制为 0 或 1，门锁 1 表示锁定。仿真不计算实际热力学、通风或安防风险。

## 兼容接口

小栖联调脚本使用如下内存配置。无需修改原项目文件。其他隔离测试实例也可参考以下配置。

```dotenv
HA_URL=http://127.0.0.1:5180
HA_TOKEN=studio-demo
HA_WRITE=true
HA_ENTITIES={"light":"light.living","lamp":"light.master_bed","curtain":"cover.living","shade":"cover.master","ac":"climate.living","tv":"media_player.living_tv","fan":"fan.study"}
HA_SENSORS={"temperature":"sensor.living_temp","pm25":"sensor.study_pm25","sleep":"binary_sensor.master_sleep","lux":"sensor.master_lux"}
HA_PRESETS={"home":"scene.home","away":"scene.away","movie":"scene.movie","sleep":"scene.sleep","morning":"scene.morning"}
```

REST 提供 /api/states、/api/states/{entity_id}、/api/services 和 /api/services/{domain}/{service}，请求头使用 Bearer 测试令牌。/api/websocket 提供 auth、get_states、get_services、楼层区域和设备实体注册表、subscribe_events、unsubscribe_events、call_service、ping。服务只接受单一目标和库内支持的操作。设备目录按实体生成，摄像头无图像流，未实现 OAuth、完整自动化引擎、历史数据库和厂商协议。

运行 `node --test tests/hub.test.mjs` 验证持久化、全库边界值、服务调用、事件订阅与小栖联调。缺少上级项目时代码会跳过联调测试。

