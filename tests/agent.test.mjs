import test from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../server/app.mjs'
import { WebSocketServer } from 'ws'
import express from 'express'
import { setTimeout as pause } from 'node:timers/promises'
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const api = async (path, body) =>
    (
      await fetch(
        base + '/api/' + path,
        body
          ? {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            }
          : {},
      )
    ).json()
  return { api, server, base }
}
test('拒绝不重复、过期确认无效、关闭控制后禁止代执行', async (t) => {
  const { api } = await serve(t, buildApp())
  const air = await api('agent/demo', { kind: 'air' })
  const id = air.agent.pending.id
  assert.equal(air.devices.find((d) => d.id === 'fan').on, false)
  await api('chat', { text: '先不了', proposalId: id })
  assert.equal((await api('state')).agent.pending, null)
  const c = await api('agent/demo', { kind: 'cold' })
  assert.ok((await api('agent/decision', { id, choice: 'yes' })).error)
  const r = await api('chat', { text: '好的', proposalId: c.agent.pending.id })
  assert.equal(r.devices.find((d) => d.id === 'ac').on, true)
  const s = await api('agent/demo', { kind: 'sun' })
  await api('profile', { ...s.profile, control: false })
  assert.ok((await api('agent/decision', { id: s.agent.pending.id, choice: 'always' })).error)
  assert.equal((await api('state')).devices.find((d) => d.id === 'shade').on, true)
})
test('睡眠遮光单独授权及撤销，偏好须先确认', async (t) => {
  const { api } = await serve(t, buildApp())
  const s = await api('agent/demo', { kind: 'sun' })
  await api('agent/decision', { id: s.agent.pending.id, choice: 'always' })
  const next = await api('agent/demo', { kind: 'sun' })
  assert.equal(next.agent.pending, null)
  assert.equal(next.devices.find((d) => d.id === 'shade').on, false)
  await api('agent/forget', {})
  assert.equal((await api('agent/demo', { kind: 'sun' })).agent.pending.kind, 'sun')
  await api('agent/demo', { kind: 'normal' })
  for (let i = 0; i < 3; i++) await api('chat', { text: '空调调到26度' })
  const b = await api('state')
  assert.equal(b.agent.pending.kind, 'learn')
  assert.equal(b.profile.temperature, 24)
  const saved = await api('agent/decision', { id: b.agent.pending.id, choice: 'yes' })
  assert.equal(saved.profile.temperature, 26)
})
test('HA WS 登录、区域继承、状态订阅、只授权指定预设，断线停止执行', async (t) => {
  const mock = express().use(express.json())
  const sent = []
  let temp = 25
  mock.get('/api/states/sensor.temp', (_, res) =>
    res.json({ state: String(temp), attributes: { unit_of_measurement: '°C' } }),
  )
  mock.get('/api/states/climate.living', (_, res) =>
    res.json({ state: 'off', attributes: { temperature: 24 } }),
  )
  mock.post('/api/services/:domain/:service', (req, res) => {
    sent.push([req.path, req.body])
    res.json([])
  })
  const { base, server } = await serve(t, mock)
  const wss = new WebSocketServer({ server, path: '/api/websocket' })
  let client
  const data = {
    get_states: [
      {
        entity_id: 'scene.cinema',
        state: '2026-11-02',
        attributes: { friendly_name: '家庭影院', secret: 'hidden' },
      },
      { entity_id: 'automation.morning', state: 'on', attributes: { friendly_name: '晨间' } },
    ],
    'config/entity_registry/list_for_display': { entities: [{ ei: 'scene.cinema', di: 'dev' }] },
    'config/area_registry/list': [{ area_id: 'living', name: '起居室', floor_id: 'one' }],
    'config/floor_registry/list': [{ floor_id: 'one', name: '一层' }],
    'config/device_registry/list': [{ id: 'dev', area_id: 'living' }],
    get_services: { scene: { turn_on: {} } },
  }
  wss.on('connection', (s) => {
    client = s
    s.send(JSON.stringify({ type: 'auth_required' }))
    s.on('message', (raw) => {
      const msg = JSON.parse(raw)
      if (msg.type === 'auth') {
        assert.equal(msg.access_token, 'mock-token')
        s.send(JSON.stringify({ type: 'auth_ok' }))
        return
      }
      s.send(
        JSON.stringify({ id: msg.id, type: 'result', success: true, result: data[msg.type] ?? null }),
      )
    })
  })
  const app = buildApp({
    HA_URL: base,
    HA_TOKEN: 'mock-token',
    HA_WRITE: 'true',
    HA_ENTITIES: '{"ac":"climate.living"}',
    HA_SENSORS: '{"temperature":"sensor.temp"}',
    HA_PRESETS: '{"movie":"scene.cinema","morning":"automation.morning"}',
  })
  const { api } = await serve(t, app)
  const { hub, agent } = app.locals
  hub.start(agent.poll)
  t.after(() => {
    hub.stop()
    wss.close()
  })
  for (let i = 0; i < 50 && !hub.describe().list[0]?.floor; i++) await pause(25)
  const h = await api('ha')
  assert.equal(h.ready, true)
  assert.equal(h.list[0].room, '起居室')
  assert.equal(h.list[0].floor, '一层')
  assert.doesNotMatch(JSON.stringify(h), /hidden|mock-token/)
  assert.ok((await api('scene', { scene: 'scene.cinema' })).error)
  const a = await api('chat', { text: '执行家庭影院' })
  assert.match(a.answer, /Home Assistant/)
  await api('scene', { scene: 'morning' })
  assert.deepEqual(sent, [
    ['/api/services/scene/turn_on', { entity_id: 'scene.cinema' }],
    ['/api/services/automation/trigger', { entity_id: 'automation.morning', skip_condition: false }],
  ])
  temp = 15
  client.send(
    JSON.stringify({
      type: 'event',
      event: {
        event_type: 'state_changed',
        data: {
          entity_id: 'sensor.temp',
          new_state: { entity_id: 'sensor.temp', state: '15', attributes: {} },
        },
      },
    }),
  )
  await pause(550)
  assert.equal(agent.snapshot().pending.kind, 'cold')
  temp = 25
  assert.ok((await api('agent/decision', { id: agent.snapshot().pending.id, choice: 'yes' })).error)
  client.close()
  await pause(100)
  assert.ok((await api('scene', { scene: 'movie' })).error)
  assert.equal(sent.length, 2)
})
