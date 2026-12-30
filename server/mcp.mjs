import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { z } from 'zod'
import { sceneNames } from './home.mjs'

export function gateway(home, source = 'MCP') {
  const server = new McpServer({ name: 'qijing-home', version: '1.0.0' })
  function register(name, description, inputSchema, action) {
    server.registerTool(name, { description, inputSchema }, async (input) => {
      try {
        if (name !== 'get_home' && (!home.state.profile.control || !home.write))
          throw Error('当前仅允许查询设备')
        return { content: [{ type: 'text', text: JSON.stringify(await action(input)) }] }
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: e.message }] }
      }
    })
  }
  register('get_home', '读取当前可用设备、状态和环境数据。', {}, async () => ({
    devices: await home.refresh(),
    environment: home.environment,
    sensors: home.sensors,
    spatial:home.spatial?await home.spatial():undefined,
    presets: home.real
      ? home.hub.presets().map(({ key, name, available }) => ({ key, name, available }))
      : undefined,
  }))
  if (home.write && home.state.profile.control) {
    if (home.devices.length)
      register(
        'set_device',
        '设置单台设备。value 自动开启，灯亮度 1–100，空调 16–30°C，窗帘 0–100，净化器 1–3 档，电视仅开关。',
        {
          id: z.enum(home.devices.map((d) => d.id)),
          on: z.boolean().optional(),
          value: z.number().int().optional(),
        },
        (arg) => home.set(arg, source),
      )
    const presets = home.real ? home.hub.presets().filter((p) => p.available) : []
    if (!home.real || presets.length)
      register(
        'run_scene',
        home.real
          ? '仅提交已授权的 HA 预设，提交不代表物理动作已完成。' +
              presets.map((p) => p.key + '=' + p.name).join('，')
          : '联动设备：home 回家，away 离家，movie 观影，sleep 睡眠。',
        { scene: z.enum(home.real ? presets.map((p) => p.key) : Object.keys(sceneNames)) },
        ({ scene }) => home.run(scene, source),
      )
  }
  return server
}
export async function withTools(home, fn) {
  const server = gateway(home, 'AI 管家')
  const client = new Client({ name: 'qijing-chat', version: '1.0.0' })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  try {
    await client.connect(b)
    const { tools } = await client.listTools()
    const call = async (name, args) => {
      if (!tools.some((t) => t.name === name)) throw Error('此工具不可用或当前仅允许查询')
      const r = await client.callTool({ name, arguments: args })
      if (r.isError)
        throw Error(r.content[0].text.startsWith('MCP error') ? '设备或参数无效' : r.content[0].text)
      return JSON.parse(r.content[0].text)
    }
    return await fn(tools, call)
  } finally {
    await client.close()
    await server.close()
  }
}
