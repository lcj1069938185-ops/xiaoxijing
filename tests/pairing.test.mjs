import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as pause } from 'node:timers/promises'
import { runtime } from '../server/runtime.mjs'
import { createSimulator } from '../home-studio/server/simulator.mjs'

async function serve(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}
async function start(t, dir, env = {}) {
  const url = await serve(t, runtime(env, dir))
  return async (path, data) => {
    const res = await fetch(
      url + '/api/' + path,
      data
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }
        : {},
    )
    return res.json()
  }
}
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'qijing-pair-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const lamp = { entity: 'light.living', slot: 'light', write: true }
async function connected(api) {
  for (let i = 0; i < 60; i++) {
    if ((await api('ha')).ready) return
    await pause(50)
  }
  assert.fail('未完成 HA WebSocket 认证和订阅')
}
test('从空家庭到模拟接入，授权单灯、回读亮度、收到订阅事件，退出不落盘', async (t) => {
  const dir = folder(t)
  const api = await start(t, dir)
  const initial = await api('state')
  assert.deepEqual(initial.devices, [])
  assert.deepEqual(initial.agent.sensors, {})
  assert.equal(initial.write, false)
  assert.equal((await api('chat', { text: '模拟接入' })).panel, 'simulate')
  const { ticket, lights } = await api('connect/discover', { simulate: true })
  assert.ok(lights.length > 1 && lights.some((l) => l.id === lamp.entity))
  assert.ok((await api('connect/confirm', { ...lamp, ticket, entity: 'light.missing' })).error)
  assert.equal((await api('connect/confirm', { ...lamp, ticket })).ok, true)
  await connected(api)
  const state = await api('state')
  assert.equal(state.simulated, true)
  assert.deepEqual(
    state.devices.map((d) => d.id),
    ['light'],
  )
  assert.ok((await api('device', { id: 'lamp', on: false })).error)
  const off = await api('chat', { text: '关闭客厅主灯' })
  assert.equal(off.devices[0].on, false)
  assert.equal((await api('chat', { text: '主灯调到60%' })).devices[0].value, 60)
  const hub = await api('ha')
  assert.ok(hub.events.some((e) => e.value === 'off'))
  assert.equal(hub.list.find((s) => s.id === lamp.entity).state, 'on')
  assert.match((await api('chat', { text: '你接入了什么' })).answer, /模拟家庭/)
  assert.equal((await api('chat', { text: '退出模拟' })).reload, true)
  assert.deepEqual((await api('state')).devices, [])
  assert.equal(existsSync(join(dir, 'connection.json')), false)
})
test('手动输入 HA 地址，错误令牌拒绝，绑定只读并在重启后保留', async (t) => {
  const dir = folder(t)
  const token = 'only-for-this-test'
  const url = await serve(t, createSimulator({ token }))
  const api = await start(t, dir)
  assert.match((await api('connect/discover', { url, token: 'bad' })).error, /令牌/)
  const result = await api('connect/discover', { url, token })
  assert.ok(!JSON.stringify(result).includes(token))
  assert.equal(
    (await api('connect/confirm', { ...lamp, ticket: result.ticket, write: false })).ok,
    true,
  )
  const reboot = await start(t, dir)
  await connected(reboot)
  const state = await reboot('state')
  assert.equal(state.devices[0].offline, undefined)
  assert.equal(state.write, false)
  assert.ok(!JSON.stringify(state).includes(token))
  assert.ok((await reboot('chat', { text: '关掉客厅主灯' })).error)
  assert.equal((await reboot('state')).devices[0].on, true)
})

test('接入时只确认一次，保留设备原名和称呼，不能把书房灯当成客厅灯', async (t) => {
  const api = await start(t, folder(t))
  await api('chat', { text: '叫我小林' })
  const found = await api('connect/discover', { simulate: true })
  const result = await api('connect/confirm', {
    ticket: found.ticket,
    entity: 'light.study',
    write: true,
  })
  assert.equal(result.ok, true)
  assert.equal(result.simulated, true)
  assert.equal(result.profile.nickname, '小林')
  assert.equal(result.devices[0].name, '书房主灯')
  assert.match(result.answer, /书房主灯/)
  assert.equal(result.logs.length, 0)
  const wrong = await api('chat', { text: '打开客厅主灯' })
  assert.equal(wrong.logs.length, 0)
  assert.match(wrong.answer, /书房主灯/)
  const right = await api('chat', { text: '把书房主灯调到百分之六十' })
  assert.equal(right.devices[0].value, 60)
  const dim = await api('chat', { text: '再暗一点' })
  assert.equal(dim.devices[0].value, 50)
  const more = await api('chat', { text: '再亮一点' })
  assert.equal(more.devices[0].value, 60)
  const query = await api('chat', { text: '你可以把它关掉吗？' })
  assert.equal(query.devices[0].on, true)
})

test('只在明确告知时记住房间，撤回控制会立即停止写入，恢复需要单独确认', async (t) => {
  const dir = folder(t)
  const url = await serve(t, createSimulator({ token: 'pair-test' }))
  const api = await start(t, dir)
  const { ticket } = await api('connect/discover', { url, token: 'pair-test' })
  const send = (text, extra = {}) => api('chat', { text, ...extra })
  const connected = await api('connect/confirm', {
    ticket,
    entity: 'light.study_desk',
    write: true,
  })
  assert.equal(connected.devices[0].room, '未分区')
  const question = await send('这盏灯在书房吗？')
  assert.equal(question.devices[0].room, '未分区')
  const placed = await send('记住，这盏灯在书房。')
  assert.equal(placed.devices[0].room, '书房')
  assert.equal(placed.logs.length, 0)
  assert.match((await send('灯在哪个房间')).answer, /书房/)
  assert.equal((await send('打开书房的灯')).devices[0].on, true)
  const blocked = await send('撤回控制权限')
  assert.equal(blocked.profile.control, false)
  assert.ok((await send('关灯')).error)
  const restart = await start(t, dir)
  const saved = await restart('state')
  assert.equal(saved.devices[0].room, '书房')
  assert.equal(saved.profile.control, false)
  const offer = await send('恢复控制')
  assert.equal(offer.profile.control, false)
  assert.ok(offer.restoreId)
  assert.equal((await send('确认恢复控制')).profile.control, false)
  const again = await send('恢复控制')
  const confirmed = await send('确认恢复控制', { restoreId: again.restoreId })
  assert.equal(confirmed.profile.control, true)
  assert.equal(confirmed.devices[0].on, true)
  assert.equal((await send('把书房的灯关掉')).devices[0].on, false)
})
