import type { CustomPlan } from './Capture'
export type Mode = 0 | 1 | 2
export type Device = {
  id: string
  name: string
  room: string
  kind: string
  x: number
  z: number
  value: number
  min: number
  max: number
  step: number
  unit: string
  readonly: boolean
}
export type Studio = {
  devices: Device[]
  scenes: { id: string; name: string }[]
  activeScene: string | null
}
export type Room = { name: string; x: number; z: number; w: number; d: number; material: string }
export type Line = [number, number, number, number]
export type Layout = {
  rooms: Room[]
  walls: Line[]
  windows: Line[]
  doors: Line[]
  custom?: CustomPlan
  design?: import('./design').Design
}
export const X = (x: number) => (x - 190) / 39.5
export const Z = (z: number) => (z - 165) / 37
function room(name: string, x: number, z: number, x2: number, z2: number, material = 'oak'): Room {
  return { name, x: X(x), z: Z(z), w: X(x2) - X(x), d: Z(z2) - Z(z), material }
}
function line([x, z, u, v]: number[]): Line {
  return [X(x), Z(z), X(u), Z(v)]
}
const raw = {
  rooms: [
    room('客厅', 190, 403, 339, 596),
    room('多功能厅', 339, 403, 411, 596),
    room('餐厅', 190, 316, 368, 403),
    room('厨房', 190, 228, 368, 316, 'tile'),
    room('走廊', 368, 358, 555, 409),
    room('次卧', 411, 409, 538, 596),
    room('主卧', 538, 467, 688, 596),
    room('衣帽间', 538, 409, 688, 467),
    room('主卫', 555, 345, 688, 409, 'tile'),
    room('北卧', 555, 228, 688, 345),
    room('客卫', 483, 228, 555, 358, 'tile'),
    room('书房', 368, 228, 483, 358),
    room('阳台', 357, 165, 580, 228, 'patio'),
    room('入户花园', 261, 134, 357, 228, 'patio'),
    room('电梯厅', 174, 42, 261, 173, 'tile'),
    room('玄关', 190, 173, 261, 228, 'oak'),
    room('电梯', 261, 42, 357, 134, 'metal'),
    room('设备平台', 155, 173, 190, 270, 'tile'),
  ],
  walls: [
    [174, 42, 196, 42],
    [248, 42, 357, 42],
    [174, 42, 174, 62],
    [174, 101, 174, 122],
    [174, 164, 174, 173],
    [174, 173, 208, 173],
    [255, 173, 261, 173],
    [261, 42, 261, 65],
    [261, 110, 261, 185],
    [261, 219, 261, 228],
    [261, 134, 357, 134],
    [357, 42, 357, 161],
    [357, 218, 357, 228],
    [155, 173, 174, 173],
    [155, 173, 155, 270],
    [155, 270, 190, 270],
    [190, 173, 190, 402],
    [190, 500, 190, 596],
    [261, 228, 383, 228],
    [460, 228, 504, 228],
    [535, 228, 559, 228],
    [666, 228, 688, 228],
    [368, 228, 368, 358],
    [368, 358, 439, 358],
    [474, 358, 506, 358],
    [483, 228, 483, 358],
    [555, 228, 555, 307],
    [555, 340, 555, 409],
    [555, 345, 688, 345],
    [688, 228, 688, 296],
    [688, 326, 688, 352],
    [688, 398, 688, 478],
    [688, 555, 688, 596],
    [411, 409, 418, 409],
    [455, 409, 508, 409],
    [544, 409, 595, 409],
    [630, 409, 688, 409],
    [411, 409, 411, 596],
    [538, 467, 538, 596],
    [508, 409, 508, 467],
    [508, 467, 538, 467],
    [190, 596, 214, 596],
    [395, 596, 427, 596],
    [522, 596, 558, 596],
    [665, 596, 688, 596],
  ],
  windows: [
    [196, 42, 248, 42],
    [357, 161, 357, 218],
    [357, 165, 580, 165],
    [580, 165, 580, 228],
    [383, 228, 460, 228],
    [504, 228, 535, 228],
    [559, 228, 666, 228],
    [688, 296, 688, 326],
    [688, 352, 688, 398],
    [688, 478, 688, 555],
    [214, 596, 395, 596],
    [427, 596, 522, 596],
    [558, 596, 665, 596],
    [190, 402, 190, 500],
  ],
  doors: [
    [174, 62, 174, 101],
    [174, 122, 174, 164],
    [261, 65, 261, 110],
    [208, 173, 255, 173],
    [261, 185, 261, 219],
    [439, 358, 474, 358],
    [555, 307, 555, 340],
    [418, 409, 455, 409],
    [508, 409, 544, 409],
    [595, 409, 630, 409],
  ],
}
export const sample: Layout = {
  rooms: raw.rooms,
  walls: raw.walls.map(line),
  windows: raw.windows.map(line),
  doors: raw.doors.map(line),
}
export function customLayout(plan: CustomPlan): Layout {
  const walls: Line[] = [],
    windows: Line[] = [],
    doors: Line[] = []
  const rooms = plan.rooms.map((r) => ({ ...r, material: /卫|厨/.test(r.name) ? 'tile' : 'oak' }))
  for (const r of rooms)
    for (const horizontal of [true, false])
      for (const far of [true, false]) {
        const axis = horizontal ? 'x' : 'z'
        const edge = horizontal ? r.z + (far ? r.d : 0) : r.x + (far ? r.w : 0)
        const start = horizontal ? r.x : r.z,
          end = start + (horizontal ? r.w : r.d)
        const emit = (a: number, b: number, list: Line[]) => {
          if (b - a > 0.02) list.push(horizontal ? [a, edge, b, edge] : [edge, a, edge, b])
        }
        let cursor = start
        const gaps = (plan.openings || [])
          .filter(
            (o) =>
              o.axis === axis &&
              Math.abs((horizontal ? o.z : o.x) - edge) < 0.18 &&
              o[axis] >= start &&
              o[axis] <= end,
          )
          .sort((a, b) => a[axis] - b[axis])
        for (const gap of gaps) {
          const lo = Math.max(cursor, gap[axis] - gap.w / 2),
            hi = Math.min(end, gap[axis] + gap.w / 2)
          emit(cursor, lo, walls)
          emit(lo, hi, gap.kind === 'window' ? windows : doors)
          cursor = Math.max(cursor, hi)
        }
        emit(cursor, end, walls)
      }
  return { rooms, walls, windows, doors, custom: plan }
}
export const center = (r: Room) => [r.x + r.w / 2, r.z + r.d / 2]
export function position(d: Device, l: Layout) {
  return l.custom ? [d.x, d.z] : [X(d.x), Z(d.z)]
}
export function customDevices(p: CustomPlan): Device[] {
  return p.items.flatMap((item, i) => {
    if (
      !['light', 'camera', 'sensor', 'ac', 'curtain', 'switch', 'vacuum', 'tv', 'lock', 'fan'].includes(
        item.kind,
      )
    )
      return []
    const analog = ['light', 'curtain', 'fan'].includes(item.kind)
    const climate = item.kind === 'ac'
    return [
      {
        ...item,
        id: item.entityId || 'preview.' + i,
        kind: climate ? 'climate' : item.kind,
        value: climate ? 24 : analog ? 70 : 0,
        min: climate ? 16 : 0,
        max: climate ? 30 : analog ? 100 : 1,
        step: 1,
        unit: climate ? '°C' : analog ? '%' : '',
        readonly: item.kind === 'sensor',
      },
    ]
  })
}
