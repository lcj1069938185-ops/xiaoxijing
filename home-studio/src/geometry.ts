import type { Design } from './design'
import { sample, type Line } from './plan'
type Room = Design['rooms'][number]
type Opening = NonNullable<Design['openings']>[number]
export type Side = '北' | '南' | '西' | '东'
export const sides: Side[] = ['北', '南', '西', '东']
const eps = 0.0011
const round = (v: number) => Math.round(v * 10000) / 10000
const near = (a: number, b: number) => Math.abs(a - b) < eps
export const length = (l: Line) => Math.hypot(l[2] - l[0], l[3] - l[1])
function span(l: Line) {
  const horizontal = near(l[1], l[3])
  const u = horizontal ? 0 : 1
  return { horizontal, at: l[1 - u], a: Math.min(l[u], l[u + 2]), b: Math.max(l[u], l[u + 2]) }
}
function segment(h: boolean, c: number, a: number, b: number): Line {
  return h ? [a, c, b, c] : [c, a, c, b]
}
export function edge(r: Room, side: Side): Line {
  const h = side === '北' || side === '南'
  return h
    ? [r.x, r.z + (side === '南' ? r.d : 0), r.x + r.w, r.z + (side === '南' ? r.d : 0)]
    : [r.x + (side === '东' ? r.w : 0), r.z, r.x + (side === '东' ? r.w : 0), r.z + r.d]
}
export const gapLine = (o: Opening): Line =>
  o.axis === 'x' ? [o.x - o.w / 2, o.z, o.x + o.w / 2, o.z] : [o.x, o.z - o.w / 2, o.x, o.z + o.w / 2]
export function union(lines: Line[]) {
  const groups = new Map<string, ReturnType<typeof span>[]>()
  for (const line of lines) {
    const s = span(line)
    if (s.b - s.a < eps) continue
    const key = String(s.horizontal) + Math.round(s.at * 1000)
    const g = groups.get(key) || []
    g.push(s)
    groups.set(key, g)
  }
  const out: Line[] = []
  for (const entries of groups.values()) {
    entries.sort((a, b) => a.a - b.a)
    let active = entries[0]
    for (const s of entries.slice(1)) {
      if (s.a <= active.b + eps) active.b = Math.max(active.b, s.b)
      else {
        out.push(segment(active.horizontal, active.at, active.a, active.b))
        active = s
      }
    }
    out.push(segment(active.horizontal, active.at, active.a, active.b))
  }
  return out
}
export function shell(p: Design): Line[] {
  if (p.structure) return p.structure
  if (p.original)
    return union(
      [...sample.walls, ...sample.doors, ...sample.windows].map(([a, b, c, d]) => [
        a + 1,
        b + 3.5,
        c + 1,
        d + 3.5,
      ]),
    )
  return union(p.rooms.flatMap((r) => sides.map((s) => edge(r, s))))
}
export function overlap(a: Line, b: Line) {
  const u = span(a),
    v = span(b)
  if (u.horizontal !== v.horizontal || !near(u.at, v.at)) return 0
  return Math.max(0, Math.min(u.b, v.b) - Math.max(u.a, v.a))
}
export function cut(source: Line[], cutters: Line[]): Line[] {
  return source.flatMap((line) => {
    const { horizontal, at, a, b } = span(line),
      ret: Line[] = []
    let cursor = a
    for (const g of cutters
      .filter((c) => overlap(c, line) > eps)
      .map(span)
      .sort((a, b) => a.a - b.a)) {
      if (g.a - cursor > eps) ret.push(segment(horizontal, at, cursor, Math.min(g.a, b)))
      cursor = Math.max(cursor, g.b)
    }
    if (b - cursor > eps) ret.push(segment(horizontal, at, cursor, b))
    return ret
  })
}
export function buildStructure(p: Design) {
  const solids = shell(p),
    doors: Line[] = [],
    windows: Line[] = []
  for (const o of p.openings || []) {
    const g = gapLine(o)
    if (!solids.some((l) => overlap(l, g) >= o.w - eps)) continue
    if ([...doors, ...windows].some((l) => overlap(l, g) > eps)) continue
    ;(o.kind === 'door' ? doors : windows).push(g)
  }
  return { walls: cut(solids, [...doors, ...windows]), doors, windows }
}
export function facing(room: Room, line: Line) {
  return sides.find((s) => overlap(edge(room, s), line) > eps)
}
export function exposedArea(r: Room, shape: ReturnType<typeof buildStructure>) {
  const measure = (list: Line[]) =>
    sides.reduce((sum, s) => sum + list.reduce((n, l) => n + overlap(edge(r, s), l), 0), 0)
  return measure(shape.walls) * 2.8 + measure(shape.windows) * 1.25 + measure(shape.doors) * 0.7
}
export function billable(p: Design, name: string) {
  return p.billable?.[name] ?? !['电梯', '电梯厅', '设备平台', '电梯井', '公摊', '公共走廊'].includes(name)
}
export function editEdge(
  p: Design,
  r: Room,
  side: Side,
  what: 'wall' | 'open' | 'door' | 'window' | 'erase',
  offset: number,
  width: number,
  index = -1,
): Design {
  const line = edge(r, side),
    s = span(line),
    original = shell(p)
  const openings = [...(p.openings || [])]
  const blocked = p.protected?.some((l) => overlap(l, line) > eps)
  if (blocked) throw Error('这面墙已锁定，先确认墙体性质再编辑。')
  if (what === 'erase') {
    openings.splice(index, 1)
    return { ...p, openings }
  }
  if (what === 'open') {
    if (!p.rooms.some((n) => n !== r && sides.some((k) => overlap(edge(n, k), line) >= length(line) - eps)))
      throw Error('只能打开与相邻房间完整共用的边界。')
    return {
      ...p,
      original: false,
      structure: cut(original, [line]),
      openings: openings.filter((o) => !overlap(line, gapLine(o))),
    }
  }
  const structure = union([...original, line])
  if (what === 'wall') return { ...p, structure, original: false }
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(offset) ||
    width < 0.25 ||
    offset < 0 ||
    offset + width > length(line) + eps
  )
    throw Error('门窗位置超出墙体，请缩小宽度或起点距离。')
  const mid = s.a + offset + width / 2
  const opening: Opening = {
    kind: what,
    axis: s.horizontal ? 'x' : 'z',
    x: s.horizontal ? mid : s.at,
    z: s.horizontal ? s.at : mid,
    w: width,
    room: r.name,
  }
  if (openings.some((o, i) => i !== index && overlap(gapLine(o), gapLine(opening)) > eps))
    throw Error('这里已有门窗，请移动开口。')
  if (index < 0) openings.push(opening)
  else openings[index] = opening
  return { ...p, structure, openings, original: false }
}
export function resizeRoom(p: Design, r: Room, delta: Partial<Room>): Design {
  const next = { ...r, ...delta }
  if (
    next.w < 0.2 ||
    next.d < 0.2 ||
    next.x < 0 ||
    next.z < 0 ||
    next.x + next.w > p.width + 0.01 ||
    next.z + next.d > p.depth + 0.01
  )
    throw Error('超出图纸范围，请调整数值。')
  if (
    p.rooms.some(
      (b) =>
        b !== r &&
        Math.min(next.x + next.w, b.x + b.w) - Math.max(next.x, b.x) > 0.001 &&
        Math.min(next.z + next.d, b.z + b.d) - Math.max(next.z, b.z) > 0.001,
    )
  )
    throw Error('与相邻房间重叠，请先留出空间。')
  const bounds = sides.map((k) => edge(r, k)),
    existing = shell(p)
  if (p.protected?.some((l) => bounds.some((b) => overlap(b, l) > eps)))
    throw Error('该房间含锁定墙体，不能整体移动或缩放。')
  const map = (x: number, z: number) => [
    next.x + ((x - r.x) * next.w) / r.w,
    next.z + ((z - r.z) * next.d) / r.d,
  ]
  const structure = cut(existing, bounds)
  // Only deform the walls touching the edited rectangle. Open edges remain open.
  for (const wall of existing) {
    for (const boundary of bounds) {
      if (overlap(wall, boundary) < eps) continue
      const a = span(wall),
        b = span(boundary)
      const l = segment(a.horizontal, a.at, Math.max(a.a, b.a), Math.min(a.b, b.b))
      const [x, z] = map(l[0], l[1]),
        [u, v] = map(l[2], l[3])
      structure.push([x, z, u, v])
    }
  }
  // Keep perpendicular junctions attached to a moved edge.
  for (const [a, b] of [
    [r.x, r.z],
    [r.x + r.w, r.z],
    [r.x, r.z + r.d],
    [r.x + r.w, r.z + r.d],
  ]) {
    const [x, z] = map(a, b)
    if (near(x, a) && near(z, b)) continue
    const touches = structure.some((l) => {
      const s = span(l),
        t = s.horizontal ? a : b
      return near(s.at, s.horizontal ? b : a) && t >= s.a - eps && t <= s.b + eps
    })
    if (touches) structure.push([a, b, x, b], [x, b, x, z])
  }
  const openings = (p.openings || []).map((o) => {
    const g = gapLine(o),
      side = facing(r, g)
    if (!side) return o
    if (overlap(g, edge(r, side)) < o.w - eps) throw Error('跨区域的门窗需要先移到单面墙上。')
    const [x, z] = map(o.x, o.z)
    return { ...o, x, z, w: o.w * (o.axis === 'x' ? next.w / r.w : next.d / r.d) }
  })
  const items = p.items.map((v) => {
    if (v.room !== r.name) return v
    const [x, z] = map(v.x, v.z)
    return { ...v, x: round(x), z: round(z) }
  })
  const result = {
    ...p,
    items,
    rooms: p.rooms.map((v) => (v === r ? next : v)),
    openings,
    structure: union(structure),
    original: false,
  }
  const before = buildStructure(p),
    after = buildStructure(result)
  if (after.windows.length !== before.windows.length || after.doors.length !== before.doors.length)
    throw Error('调整会使门窗脱离墙体，请先修改开口。')
  return result
}
export function partition(p: Design, r: Room, name: string, axis: 'w' | 'd', size: number): Design {
  if (!Number.isFinite(size) || size < 0.6 || size > r[axis] - 0.6) throw Error('分隔后的房间过小。')
  const k = axis === 'w' ? 'x' : 'z'
  const first = { ...r, [axis]: size },
    second = { ...r, name, [axis]: r[axis] - size, [k]: r[k] + size }
  const line = edge(second, axis === 'w' ? '西' : '北')
  if (
    p.openings?.some(
      (o) => o.axis === k && facing(r, gapLine(o)) && Math.abs(o[k] - second[k]) < o.w / 2 - eps,
    )
  )
    throw Error('分隔线穿过门窗，请换一个位置。')
  const items = p.items.map((i) => (i.room === r.name && i[k] > second[k] ? { ...i, room: name } : i))
  const openings = (p.openings || []).map((o) =>
    o.room === r.name && o[k] > second[k] ? { ...o, room: name } : o,
  )
  const w = Math.min(0.9, length(line) * 0.7)
  const door: Opening = {
    kind: 'door',
    room: name,
    x: (line[0] + line[2]) / 2,
    z: (line[1] + line[3]) / 2,
    w,
    axis: k === 'x' ? 'z' : 'x',
  }
  return {
    ...p,
    original: false,
    structure: union([...shell(p), line]),
    rooms: [...p.rooms.map((v) => (v === r ? first : v)), second],
    items,
    openings: [...openings, door],
    finishes: { ...p.finishes, [name]: p.finishes[r.name] },
    billable: { ...p.billable, [name]: billable(p, r.name) },
  }
}
export function suggestPartition(p: Design, r: Room, only?: 'w' | 'd') {
  const axes: ('w' | 'd')[] = only ? [only] : r.w > r.d ? ['w', 'd'] : ['d', 'w']
  for (const axis of axes) {
    for (let delta = 0; delta <= r[axis] / 2; delta += 0.05)
      for (const sign of [1, -1]) {
        const size = Math.round((r[axis] / 2 + sign * delta) * 100) / 100
        if (size < 0.6 || size > r[axis] - 0.6) continue
        try {
          partition(p, r, '新区域', axis, size)
          return { axis, size }
        } catch {}
      }
  }
  return { axis: axes[0], size: round(r[axes[0]] / 2) }
}
