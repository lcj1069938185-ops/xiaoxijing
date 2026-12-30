import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
const { outputFiles } = await build({
  bundle: true,
  stdin: {
    contents: "export * from './src/design'; export * from './src/geometry'",
    resolveDir: process.cwd(),
  },
  write: false,
  format: 'esm',
})
const {
  example,
  resizeRoom,
  editEdge,
  shell,
  edge,
  partition,
  estimate,
  furnished,
  buildStructure,
  overlap,
  fromPlan,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
test('主卧缩小 5 cm 后保留门窗数、开放客餐厅和远端墙体', () => {
  const p = example(),
    master = p.rooms.find((r) => r.name === '主卧'),
    living = p.rooms[0]
  const altered = resizeRoom(p, master, { w: master.w - 0.05 })
  const a = buildStructure(p),
    b = buildStructure(altered)
  assert.equal(b.doors.length, 10)
  assert.equal(b.windows.length, 14)
  for (const name of ['walls', 'windows', 'doors'])
    assert.deepEqual(b[name].filter((l) => l[2] < 6).sort(), a[name].filter((l) => l[2] < 6).sort())
  assert.equal(
    shell(altered).some((l) => overlap(l, edge(living, '北')) > 0),
    false,
  )
  assert.throws(() => resizeRoom({ ...p, protected: [edge(master, '东')] }, master, { w: master.w - 0.05 }))
})
test('共享墙只建一次，门窗双面扣减，同一面不重复开口', () => {
  let p = fromPlan(
    {
      width: 8,
      depth: 4,
      name: '两间',
      rooms: [
        { x: 0, z: 0, w: 4, d: 4, name: '甲' },
        { x: 4, z: 0, w: 4, d: 4, name: '乙' },
      ],
      items: [],
    },
    false,
  )
  const [a, b] = p.rooms
  assert.equal(shell(p).length, 5)
  const old = estimate(p)
  p = editEdge(p, a, '东', 'door', 0.8, 1)
  assert.equal(buildStructure(p).doors.length, 1)
  assert.throws(() => editEdge(p, b, '西', 'window', 1, 0.8))
  assert.equal(
    estimate(p)
      .rows.filter((r) => r.key === 'white')
      .reduce((n, r) => n + r.qty, 0)
      .toFixed(1),
    '85.4',
  )
  p = editEdge(p, a, '东', 'window', 2, 1, 0)
  assert.equal(buildStructure(p).windows.length, 1)
  assert.equal(buildStructure(p).doors.length, 0)
  p = editEdge(p, a, '东', 'open', 0, 0)
  assert.equal(buildStructure(p).windows.length, 0)
  p = editEdge(p, b, '西', 'wall', 0, 0)
  assert.equal(estimate(p).total, old.total)
})
test('分隔房间时保留开放边界，不切穿窗洞', () => {
  const p = example(),
    r = p.rooms[0]
  assert.throws(() => partition(p, r, '新房间', 'w', r.w / 2), /门窗/)
  const b = partition(p, r, '阅读区', 'd', 3.4)
  assert.equal(buildStructure(b).doors.length, 11)
  assert.equal(buildStructure(b).windows.length, 14)
  assert.equal(b.rooms.length, p.rooms.length + 1)
  assert.equal(
    shell(b).some((l) => overlap(l, edge(r, '北')) > 0),
    false,
  )
})
test('电梯、电梯厅和设备平台默认排除，支持按实际施工范围覆盖', () => {
  const p = furnished(example(), 'oak'),
    result = estimate(p)
  assert.equal(result.rows.filter((r) => ['电梯', '电梯厅', '设备平台'].includes(r.room)).length, 0)
  const withLift = estimate({ ...p, billable: { 电梯: true } })
  assert.ok(withLift.hard > result.hard)
  assert.equal(result.soft, withLift.soft)
  assert.equal(estimate({ ...p, rates: { extra: 1200 } }).total, result.total + 1200)
})
test('两间相邻房间地面只计 52 平方米，门宽更新后重开不漂移', () => {
  const p = fromPlan(
    {
      width: 13,
      depth: 4,
      name: '两间',
      rooms: [
        { x: 0, z: 0, w: 6, d: 4, name: '甲' },
        { x: 6, z: 0, w: 7, d: 4, name: '乙' },
      ],
      items: [],
    },
    false,
  )
  const opened = editEdge(p, p.rooms[0], '东', 'door', 1, 1)
  const saved = JSON.parse(JSON.stringify(editEdge(opened, opened.rooms[1], '西', 'door', 1.5, 0.9, 0)))
  assert.equal(
    estimate(saved)
      .rows.filter((r) => r.key === 'oak')
      .reduce((s, r) => s + r.qty, 0),
    52,
  )
  assert.deepEqual(buildStructure(saved).doors, [[6, 1.5, 6, 2.4]])
})
test('从 5 m 校准到 5.4 m，深度 4.2 m，面积 22.68 平方米', () => {
  const p = fromPlan(
    { width: 8, depth: 6, name: '客厅', rooms: [{ x: 0, z: 0, w: 5, d: 4.2, name: '客厅' }], items: [] },
    false,
  )
  const result = resizeRoom(p, p.rooms[0], { w: 5.4 })
  assert.equal(estimate(result).rows.find((r) => r.key === 'oak').qty, 22.68)
})
