import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { createServer } from 'node:http'
import { createStudio } from '../server/index.mjs'
import { space } from '../server/space.mjs'
import { modelId } from '../server/workflows.mjs'

async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}
test('商品、房间方案、毛坯、带视频帧的实景还原统一使用 Astra，忽略客户端模型覆盖', async (t) => {
  const seen = []
  const proxy = express().use(express.json())
  proxy.post('/v1/chat/completions', (req, res) => {
    const { messages, model } = req.body
    seen.push({ model, messages })
    const content = JSON.stringify({
      name: '桌子',
      kind: 'table',
      placements: [],
      rooms: [{ name: '客厅', x: 0, z: 0, w: 4, d: 3 }],
      items: [],
    })
    res.json({ model, choices: [{ message: { content } }] })
  })
  const origin = await listen(t, createServer(proxy))
  const env = { VISION_BASE_URL: origin + '/v1', VISION_API_KEY: 'fake-key', VISION_MODEL: modelId }
  const base = await listen(t, createStudio({ env }))
  const image = 'data:image/jpeg;base64,AA=='
  for (const [path, payload] of [
    ['workflow/product', { text: '餐桌', image }],
    ['workflow/design', { text: '客厅' }],
    ['vision', { journey: 'buy', width: 4, depth: 3, rooms: [], photos: [], plan: image }],
    [
      'vision',
      {
        journey: 'live',
        width: 4,
        depth: 3,
        rooms: [],
        photos: [{ src: image, room: '全屋' }],
        plan: image,
      },
    ],
  ]) {
    const r = await fetch(base + '/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, model: 'other' }),
    })
    assert.equal(r.status, 200)
    assert.doesNotMatch(await r.text(), /fake-key/)
  }
  assert.equal(seen.length, 4)
  assert.ok(seen.every((s) => s.model === 'codex/gpt-6.3-astra'))
  assert.match(seen[2].messages[0].content, /毛坯/)
  assert.equal(seen[3].messages[1].content.filter((p) => p.type === 'image_url').length, 2)
})
test('发布到管家的空间不带原图、报价、说明或密钥，拒绝重复绑定和越界', () => {
  const p = {
    name: '测试户型',
    width: 10,
    depth: 5,
    photos: ['private'],
    rooms: [{ name: '客厅', x: 0, z: 0, w: 6, d: 5 }],
    items: [
      {
        name: '客厅灯',
        room: '客厅',
        x: 2,
        z: 1,
        w: 0.4,
        d: 0.4,
        h: 0.1,
        kind: 'light',
        price: 500,
        angle: 0,
        entityId: 'light.living',
        notes: 'private',
      },
    ],
  }
  const snapshot = space(p)
  assert.equal(snapshot.items[0].entityId, 'light.living')
  assert.doesNotMatch(JSON.stringify(snapshot), /photos|price|private|notes/)
  assert.throws(() => space({ ...p, items: [...p.items, ...p.items] }))
  assert.throws(() => space({ ...p, items: [{ ...p.items[0], x: 9 }] }))
})
test('Sculta 从数值参数生成 STEP，拒绝非法尺寸', async (t) => {
  const base = await listen(t, createStudio())
  const cad = (body) =>
    fetch(base + '/api/cad', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  for (const kind of ['table', 'cabinet', 'bed']) {
    const res = await cad({ kind, w: 1, d: 0.5, h: 0.7 })
    assert.equal(res.status, 200)
    assert.match(await res.text(), /^ISO-10303-21/)
  }
  assert.equal((await cad({ kind: 'table', w: 'wrong', d: 1, h: 1 })).status, 400)
})
