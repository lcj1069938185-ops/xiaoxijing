import express from 'express'
import { mkdirSync, writeFileSync, readFileSync, renameSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { exportMesh } from 'sculta-3d'
const clean = (s) =>
  String(s || '')
    .trim()
    .slice(0, 72)
function num(n, min = 0, max = 200) {
  if (!Number.isFinite(n) || n < min || n > max) throw Error('尺寸或坐标无效')
  return Number(n.toFixed(3))
}
export function space(p) {
  const width = num(p.width, 1),
    depth = num(p.depth, 1)
  if (
    !Array.isArray(p.rooms) ||
    !p.rooms.length ||
    p.rooms.length > 80 ||
    !Array.isArray(p.items) ||
    p.items.length > 500
  )
    throw Error('请检查房间和设备数量')
  const rooms = p.rooms.map((r) => ({
    name: clean(r.name),
    x: num(r.x),
    z: num(r.z),
    w: num(r.w, 0.1),
    d: num(r.d, 0.1),
  }))
  if (
    new Set(rooms.map((r) => r.name)).size !== rooms.length ||
    rooms.some((r) => !r.name || r.x + r.w > width + 0.02 || r.z + r.d > depth + 0.02)
  )
    throw Error('房间重名或超出图纸范围')
  const used = new Set()
  const items = p.items.map((i) => {
    const r = rooms.find((r) => r.name === i.room)
    const x = num(i.x),
      z = num(i.z)
    if (!r || x < r.x - 0.02 || x > r.x + r.w + 0.02 || z < r.z - 0.02 || z > r.z + r.d + 0.02)
      throw Error('请检查物品所在房间')
    const out = {
      name: clean(i.name),
      kind: clean(i.kind),
      room: r.name,
      x,
      z,
      w: num(i.w, 0.01, 15),
      d: num(i.d, 0.01, 15),
      h: num(i.h, 0.01, 8),
      angle: num(i.angle, 0, 360),
      color: /^#[0-9a-f]{6}$/i.test(i.color) ? i.color : '#c8b49a',
    }
    if (i.entityId) {
      if (!/^[a-z_]+\.[a-z0-9_]+$/.test(i.entityId) || used.has(i.entityId))
        throw Error('设备标识无效或重复')
      used.add(i.entityId)
      out.entityId = i.entityId
    }
    return out
  })
  const openings = (p.openings || []).slice(0, 200).map((o) => ({
    room: clean(o.room),
    x: num(o.x),
    z: num(o.z),
    w: num(o.w, 0.01),
    kind: o.kind === 'door' ? 'door' : 'window',
    axis: o.axis === 'x' ? 'x' : 'z',
  }))
  const structure = p.structure?.slice(0, 1000).map((l) => {
    if (!Array.isArray(l) || l.length !== 4 || (l[0] !== l[2] && l[1] !== l[3])) throw Error('墙体数据无效')
    return l.map((v, i) => num(v, 0, (i % 2 ? depth : width) + 0.02))
  })
  return {
    version: 1,
    structure,
    name: clean(p.name),
    original: p.original === true,
    width,
    depth,
    rooms,
    items,
    openings,
    updated: new Date().toISOString(),
  }
}
export function registerSpace(app, file) {
  app.get('/api/space', (_, res) =>
    res.json(file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null),
  )
  app.post('/api/space', express.json({ limit: '512kb' }), (req, res) => {
    const data = space(req.body)
    if (!file) return res.sendStatus(503)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file + '.tmp', JSON.stringify(data))
    renameSync(file + '.tmp', file)
    res.json(data)
  })
  app.delete('/api/space', (req, res) => {
    if (req.get('X-Studio-Confirm') !== 'remove') return res.sendStatus(403)
    if (file && existsSync(file)) writeFileSync(file, 'null')
    res.json(null)
  })
  app.post('/api/cad', express.json({ limit: '1kb' }), async (req, res) => {
    const { kind } = req.body
    const [w, d, h] = ['w', 'd', 'h'].map((k) => num(req.body[k], 0.12, 8))
    const f = (v) => Number(v.toFixed(5))
    let code = 'part = box(' + [w, d, h].join(',') + ')'
    if (kind === 'table' || kind === 'chair') {
      const t = f(Math.min(0.045, h * 0.16))
      const leg = f(Math.min(0.06, w * 0.12, d * 0.12))
      code = 'part = box(' + [w, d, t].join(',') + ', z0=' + f(h - t) + ')'
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          code +=
            ' | add(box(' +
            [leg, leg, f(h - t / 2)].join(',') +
            ', z0=0), at=(' +
            [f(a * (w / 2 - leg)), f(b * (d / 2 - leg)), 0].join(',') +
            '))'
    } else if (kind === 'cabinet') {
      const t = f(Math.min(w, d, h) * 0.055)
      code += ' | cut(box(' + [f(w - 2 * t), d, f(h - 2 * t)].join(',') + '), at=(0,' + t + ',0))'
    } else code += ' | bevel(vertical,' + f(Math.min(0.035, Math.min(w, d) * 0.09)) + ',segs=3)'
    const bytes = await exportMesh(code, 'step')
    res.type('application/step').send(Buffer.from(bytes))
  })
}
