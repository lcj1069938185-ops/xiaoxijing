import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { buildApp } from '../server/app.mjs'
import { defaults } from '../server/home.mjs'

async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const api = async (path, body) =>
    (
      await fetch(
        base + '/api/' + path,
        body
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }
          : {},
      )
    ).json()
  return { base, api }
}
test('场景、历史指代、个人偏好与状态回读', async (t) => {
  const { api } = await listen(t, buildApp())
  await api('profile', { ...defaults, temperature: 27, nickname: '阿明' })
  const a = await api('chat', { text: '我回家了' })
  assert.match(a.answer, /阿明.*27°C/)
  const b = await api('chat', { text: '我要看电影' })
  assert.deepEqual(
    b.trace.map((x) => x.name),
    ['get_home', 'run_scene'],
  )
  assert.equal(b.devices[0].value, 15)
  assert.equal(b.devices[3].on, true)
  const c = await api('chat', { text: '把它关掉', history: [{ role: 'user', content: '电视开着吗' }] })
  assert.equal(c.devices[3].on, false)
  assert.ok((await api('chat', { text: '空调调到 50 度' })).error)
  assert.ok((await api('device', { id: 'lock', on: true })).error)
  assert.equal((await api('state')).devices[1].value, 27)
})
test('MCP HTTP 发现与调用，切换只读后旧客户端也无法写入', async (t) => {
  const { api, base } = await listen(t, buildApp())
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp')))
  t.after(() => client.close())
  assert.equal((await client.listTools()).tools.length, 3)
  const cmd = { name: 'set_device', arguments: { id: 'light', on: false } }
  await client.callTool(cmd)
  assert.equal((await api('state')).devices[0].on, false)
  await api('profile', { ...defaults, control: false })
  assert.deepEqual(
    (await client.listTools()).tools.map((t) => t.name),
    ['get_home'],
  )
  assert.ok((await client.callTool({ ...cmd, arguments: { id: 'light', on: true } })).isError)
  assert.ok((await api('chat', { text: '打开客厅主灯' })).error)
  assert.equal((await api('state')).devices[0].on, false)
})
test('模型工具回合 → MCP → HA 服务 → 回读，关闭历史后不带上轮消息', async (t) => {
  const mock = express().use(express.json())
  const turns = [],
    calls = []
  let brightness = 50
  mock.get('/api/states/light.living', (req, res) => {
    if (req.get('authorization') !== 'Bearer fake-ha') return res.sendStatus(401)
    res.json({ state: 'on', attributes: { brightness } })
  })
  mock.post('/api/services/light/turn_on', (req, res) => {
    calls.push(req.body)
    brightness = Math.round(req.body.brightness_pct * 2.55)
    res.json([])
  })
  mock.post('/v1/chat/completions', (req, res) => {
    turns.push(req.body)
    const message =
      turns.length === 1
        ? {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'c1',
                type: 'function',
                function: { name: 'set_device', arguments: '{"id":"light","value":60}' },
              },
            ],
          }
        : { role: 'assistant', content: '已调到 60%' }
    res.json({ choices: [{ message }] })
  })
  const { base } = await listen(t, mock)
  const env = {
    HA_URL: base,
    HA_TOKEN: 'fake-ha',
    HA_ENTITIES: '{"light":"light.living"}',
    HA_WRITE: 'true',
    LLM_BASE_URL: base + '/v1',
    LLM_MODEL: 'mock',
  }
  const { api } = await listen(t, buildApp(env))
  await api('profile', { ...defaults, history: false, persona: '简短一些' })
  const result = await api('chat', {
    text: '主灯调到60%',
    history: [{ role: 'user', content: 'previous-secret' }],
  })
  assert.equal(result.answer, '已调到 60%')
  assert.equal(result.devices.length, 1)
  assert.equal(result.devices[0].value, 60)
  assert.deepEqual(calls, [{ entity_id: 'light.living', brightness_pct: 60 }])
  assert.doesNotMatch(JSON.stringify(turns), /previous-secret|fake-ha/)
  assert.match(JSON.stringify(turns), /简短一些/)
  assert.equal(turns[1].messages.at(-1).tool_call_id, 'c1')
  assert.equal(JSON.parse(turns[1].messages.at(-1).content).value, 60)
  const ro = await listen(t, buildApp({ ...env, HA_WRITE: 'false' }))
  assert.ok((await ro.api('device', { id: 'light', on: false })).error)
  assert.equal(calls.length, 1)
})
test('同一次对话中，模型调换参数顺序重试也只执行一次', async (t) => {
  const mock = express().use(express.json())
  const commands = [
    { id: 'light', value: 60 },
    { value: 60, id: 'light' },
  ]
  mock.post('/v1/chat/completions', (req, res) => {
    const args = commands.shift()
    const message = { role: 'assistant', content: '已调到 60%' }
    if (args) {
      message.tool_calls = [
        {
          id: 'call-' + commands.length,
          type: 'function',
          function: { name: 'set_device', arguments: JSON.stringify(args) },
        },
      ]
    }
    res.json({ choices: [{ message }] })
  })
  const { base } = await listen(t, mock)
  const { api } = await listen(t, buildApp({ LLM_BASE_URL: base + '/v1', LLM_MODEL: 'mock' }))
  const result = await api('chat', { text: '主灯调到60%' })
  const state = await api('state')
  assert.equal(state.logs.filter((entry) => entry.source === 'AI 管家').length, 1)
  assert.match(result.error, /已阻止重复操作/)
})
test('拒绝跨站写入、未知实体和错误映射', async (t) => {
  const { base } = await listen(t, buildApp())
  const r = await fetch(base + '/api/device', {
    method: 'POST',
    headers: { Origin: 'https://example.org', 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(r.status, 403)
  assert.throws(() =>
    buildApp({ HA_URL: 'http://localhost', HA_TOKEN: 'x', HA_ENTITIES: '{"light":"lock.front"}' }),
  )
})
