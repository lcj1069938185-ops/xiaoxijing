import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createStudio } from '../server/index.mjs'
import { createHome, catalog } from '../server/hub.mjs'
import { demoEnv } from '../server/agent-demo.mjs'

async function listen(t, server) {
  await new Promise((resolve) => {
    server = server.listen(0, '127.0.0.1', resolve)
  })
  t.after(() => server.close())
  const port = server.address().port
  const request = (path, body, token = 'studio-demo') =>
    fetch('http://127.0.0.1:' + port + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: body ? JSON.stringify(body) : undefined,
    })
  return { port, request }
}
test('studio inventory and persisted controls', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'qijing-hub-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'state.json')
  const home = createHome(file)
  assert.equal(new Set(catalog.map((d) => d.id)).size, catalog.length)
  assert.equal(new Set(catalog.map((d) => d.room)).size, 15)
  assert.equal(home.snapshot().devices.length, 106)
  assert.ok(catalog.every((d) => d.x > 175 && d.x < 690 && d.z > 39 && d.z < 598))
  for (const d of catalog) {
    assert.throws(() => home.act({ id: d.id, value: d.max + 1, simulate: d.readonly }))
    home.act({ id: d.id, value: d.min, simulate: d.readonly })
    home.act({ id: d.id, value: d.max, simulate: d.readonly })
  }
  home.act({ scene: 'movie' })
  assert.equal(createHome(file).snapshot().activeScene, 'movie')
  assert.equal(createHome(file).entity('cover.living').state, 'closed')
  home.act({ reset: true })
  assert.deepEqual(createHome(file).snapshot().devices, catalog)
})
test('REST services, read-only enforcement and injected scenarios', async (t) => {
  const { request: r } = await listen(t, createStudio())
  assert.equal((await r('states', null, 'wrong')).status, 401)
  assert.equal((await r('studio', { id: 'sensor.living_temp', value: 16 })).status, 400)
  assert.equal((await r('studio', { id: 'sensor.living_temp', value: 16, simulate: true })).status, 200)
  assert.equal((await r('services/fan/turn_on', { entity_id: 'light.living' })).status, 400)
  const states = await (await r('states')).json()
  assert.equal(states.length, 111)
  for (const [id, sensor, value] of [
    ['air', 'sensor.study_pm25', '86'],
    ['cold', 'climate.living', 'off'],
    ['sun', 'binary_sensor.master_sleep', 'on'],
    ['smoke', 'binary_sensor.kitchen_smoke', 'on'],
    ['leak', 'binary_sensor.kitchen_leak', 'on'],
    ['normal', 'binary_sensor.kitchen_leak', 'off'],
  ]) {
    const res = await r('studio', { event: id })
    assert.equal(res.status, 200)
    assert.equal((await (await r('states/' + sensor)).json()).state, value)
  }
  for (const s of ['home', 'away', 'movie', 'sleep', 'morning']) {
    assert.equal((await r('services/scene/turn_on', { entity_id: 'scene.' + s })).status, 200)
    assert.equal((await (await r('studio')).json()).activeScene, s)
  }
})
test('HA WS handshake, registry, state_changed and dismiss subscriptions', async (t) => {
  const { request: r, port } = await listen(t, createStudio())
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/api/websocket')
  t.after(() => ws.close())
  const received = []
  ws.onmessage = (e) => received.push(JSON.parse(e.data))
  const next = async () => {
    for (let i = 0; i < 100 && !received.length; i++) await sleep(10)
    assert.ok(received.length)
    return received.shift()
  }
  const send = (data) => ws.send(JSON.stringify(data))
  assert.equal((await next()).type, 'auth_required')
  send({ type: 'auth', access_token: 'studio-demo' })
  assert.equal((await next()).type, 'auth_ok')
  send({ id: 1, type: 'config/area_registry/list' })
  assert.equal((await next()).result.length, 15)
  send({ id: 2, type: 'subscribe_events', event_type: 'state_changed' })
  assert.equal((await next()).success, true)
  await r('studio', { id: 'cover.master', value: 19 })
  const event = await next()
  assert.equal(event.id, 2)
  assert.equal(event.event.data.new_state.attributes.current_position, 19)
  send({ id: 3, type: 'unsubscribe_events', subscription: 2 })
  assert.equal((await next()).success, true)
  await r('studio', { id: 'cover.master', value: 31 })
  send({ id: 4, type: 'ping' })
  assert.equal((await next()).type, 'pong')
})
test(
  'isolated parent agent co-simulation',
  { skip: !existsSync(new URL('../../server/app.mjs', import.meta.url)) },
  async (t) => {
    const { buildApp } = await import('../../server/app.mjs')
    const { port, request: r } = await listen(t, createStudio())
    const agent = buildApp(demoEnv(port))
    const { hub, sync } = agent.locals
    hub.start(sync)
    t.after(() => hub.stop())
    const until = async (f) => {
      for (let i = 0; i < 120; i++) {
        if (f()) return
        await sleep(20)
      }
      assert.fail('timeout waiting for agent')
    }
    await until(() => hub.describe().ready && hub.describe().areas.length === 15)
    const { request: a } = await listen(t, agent)
    const chat = await (await a('chat', { text: '我要看电影' })).json()
    assert.ok(chat.answer.includes('观影'))
    assert.equal((await (await r('studio')).json()).activeScene, 'movie')
    await r('studio', { event: 'air' })
    await until(() => agent.locals.agent.snapshot().pending?.kind === 'air')
    const ack = await (
      await a('agent/decision', { id: agent.locals.agent.snapshot().pending.id, choice: 'yes' })
    ).json()
    assert.ok(ack.answer.includes('2 档'))
    assert.equal((await (await r('states/fan.study')).json()).attributes.percentage, 67)
    await r('studio', { event: 'sun' })
    await until(() => agent.locals.agent.snapshot().pending?.kind === 'sun')
    await a('agent/decision', { id: agent.locals.agent.snapshot().pending.id, choice: 'yes' })
    assert.equal((await (await r('states/cover.master')).json()).state, 'closed')
  },
)
