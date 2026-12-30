import {moreProducts} from './MoreFurniture'
import {extras} from './CostPlanner'
import type { CustomPlan } from './Capture'
import { sample, type Layout, type Line } from './plan'
import { buildStructure, exposedArea, billable } from './geometry'
export type Product = {
  sku: string
  name: string
  kind: string
  w: number
  d: number
  h: number
  color: string
  price: number | null
  source?: string
  at?: string
  favorite?:boolean
  history?:{price:number;date:string}[]
  asset?:string
}
export type Piece = Product & { x: number; z: number; room: string; angle: number; entityId?: string;spatial?:{yaw:number;range:number;fov:number} }
export type Detail={ceiling:boolean;trim:boolean;slats:boolean;cove:boolean;beam:boolean;column:boolean;style:'warm'|'cool'|'wood'}
export type Design = Omit<CustomPlan, 'items'> & {
  items: Piece[]
  finishes: Record<string, { floor: string; paint: string }>
  original?: boolean
  structure?: Line[]
  protected?: Line[]
  billable?: Record<string, boolean>
  rates: Record<string, number>
  budget: number
  details?:Record<string,Detail>
  costPlan?:{lines:{id:string;name:string;qty:number;unit:string;rate:number;source:string;date:string}[],reserve:number,enabled:boolean}
  floorName?: string
  sun?:import('./Solar').SunPlan
  eyeHeight?: number
}
export const products: Product[] = [
  ['sofa', '双人布艺沙发', 'sofa', 1.85, 0.86, 0.82, '#acc1ad', 1699],
  ['table', '拉克茶几', 'table', 1.18, 0.78, 0.45, '#e6dfd0', 299],
  ['chair', '曲木餐椅', 'chair', 0.48, 0.51, 0.82, '#b88654', 269],
  ['bed', '马尔姆高床架', 'bed', 1.96, 2.09, 1, '#e6e0d3', 1499],
  ['shelf', '毕利书架', 'cabinet', 0.8, 0.28, 2.02, '#efece1', 399],
  ['desk', '原木餐桌', 'table', 1.5, 0.85, 0.75, '#bd8e61', 1199],
  ['rug', '羊毛地毯', 'rug', 2.4, 1.7, 0.025, '#d1be9e', 560],
  ['plant', '盆栽橄榄树', 'plant', 0.52, 0.52, 1.34, '#51795b', 159],
  ['chest', '胡桃木边柜', 'cabinet', 1.3, 0.38, 0.86, '#996745', 1280],
  ['lamp', '智能吸顶灯', 'light', 0.48, 0.48, 0.09, '#fff9dd', 399],
  ['tv', '智能电视', 'tv', 1.45, 0.12, 0.88, '#252d36', 2999],
  ['ac', '壁挂空调', 'ac', 0.92, 0.23, 0.32, '#f5f5f3', 2699],
  ['blind', '电动窗帘', 'curtain', 2, 0.1, 2.45, '#dbcfbc', 999],
  ['camera', '智能摄像头', 'camera', 0.13, 0.14, 0.15, '#39484d', 199],
  ['fan', '空气净化器', 'fan', 0.32, 0.32, 0.62, '#ecefe9', 899],
  ['sensor', '环境传感器', 'sensor', 0.15, 0.09, 0.15, '#f2f1ee', 99],
  ['vacuum', '扫地机器人', 'vacuum', 0.36, 0.36, 0.11, '#34484d', 1599],
  ['lock', '智能门锁', 'lock', 0.15, 0.08, 0.38, '#334145', 1199],
  ['switch', '智能开关', 'switch', 0.12, 0.06, 0.12, '#e7e9ed', 109],
  ['other', '定制收纳', 'other', 1.4, 0.6, 2.2, '#c3a07e', 2800],
].map(([sku, name, kind, w, d, h, color, price]) => ({ sku, name, kind, w, d, h, color, price }) as Product)
products.push(...moreProducts)
const references: Record<string, string> = {
  table: 'lack-la-ke-cha-ji-bai-se-40449899',
  bed: 'malm-bed-frame-high-white-luroey-s59009447',
  shelf: '00522047',
}
for (const p of products)
  if (references[p.sku]) {
    p.source = 'https://www.ikea.cn/cn/zh/p/' + references[p.sku] + '/'
    p.at = '2026-12-29'
  }
export const smart = ['light', 'camera', 'sensor', 'ac', 'curtain', 'switch', 'vacuum', 'tv', 'lock', 'fan']
export const finishes: Record<string, [string, string, number]> = {
  cement: ['清水毛坯', '#a8aba9', 0],
  oak: ['白橡木地板', '#dcbe92', 198],
  walnut: ['胡桃木地板', '#936446', 286],
  tile: ['浅灰地砖', '#c8c8c6', 138],
  stone: ['暖白石材', '#e1ded4', 328],
  raw: ['水泥墙面', '#c7c7c0', 0],
  white: ['暖白乳胶漆', '#faf4e9', 35],
  sage: ['鼠尾草绿', '#adbdae', 46],
  sand: ['燕麦米色', '#dfc8ad', 46],
  blue: ['雾霾蓝灰', '#97abb9', 46],
}
export const wood = ['cement', 'oak', 'walnut', 'tile', 'stone'],
  paint = ['raw', 'white', 'sage', 'sand', 'blue']
export const money = (n: number) => '¥' + Math.round(n).toLocaleString('zh-CN')
export function product(v: Partial<Product>): Product {
  const base = products.find((p) => p.kind === v.kind) || products.at(-1)!
  const valid = (n: number | undefined, max: number, f: number) =>
    n && Number.isFinite(n) && n > 0 && n <= max ? n : f
  return {
    ...base,
    sku: 'user-' + crypto.randomUUID(),
    source: undefined,
    at: undefined,
    name: String(v.name || base.name).slice(0, 50),
    w: valid(v.w, 15, base.w),
    d: valid(v.d, 15, base.d),
    h: valid(v.h, 8, base.h),
    price: typeof v.price === 'number' && v.price >= 0 && Number.isFinite(v.price) ? v.price : null,
    color: /^#[a-f\d]{6}$/i.test(v.color || '') ? v.color! : base.color,
  }
}
export const scale = (n: number) => Math.round(n * 1000) / 1000
export function fromPlan(p: CustomPlan, bare: boolean): Design {
  const items = bare
    ? []
    : p.items.map((i) => ({
        ...product(i),
        room: i.room,
        x: i.x,
        z: i.z,
        angle: i.angle || 0,
        entityId: i.entityId,
      }))
  return {
    ...p,
    items,
    finishes: Object.fromEntries(
      p.rooms.map((r) => [
        r.name,
        bare
          ? { floor: 'cement', paint: 'raw' }
          : { floor: /卫|厨/.test(r.name) ? 'tile' : 'oak', paint: 'white' },
      ]),
    ),
    rates: {},
    budget: 100000,
  }
}
export function example() {
  const rooms = sample.rooms.map((r) => ({ ...r, x: r.x + 1, z: r.z + 3.5 }))
  const openings = (['doors', 'windows'] as const).flatMap((k) =>
    sample[k].map(([x, z, a, b]) => {
      const cx = (x + a) / 2 + 1,
        cz = (z + b) / 2 + 3.5
      const room = rooms.find(
        (r) => cx >= r.x - 0.05 && cx <= r.x + r.w + 0.05 && cz >= r.z - 0.05 && cz <= r.z + r.d + 0.05,
      )
      return {
        room: room?.name || '客厅',
        x: cx,
        z: cz,
        w: Math.hypot(x - a, z - b),
        kind: k === 'doors' ? ('door' as const) : ('window' as const),
        axis: x === a ? ('z' as const) : ('x' as const),
      }
    }),
  )
  return {
    ...fromPlan({ name: '光谷之家', width: 13.8, depth: 15.3, rooms, items: [], openings }, true),
    original: true,
  }
}
export function furnished(p: Design, style: string) {
  const items: Piece[] = []
  for (const r of p.rooms) {
    const add = (id: string, u: number, v: number, angle = 0) => {
      const part = {
        ...products.find((g) => g.sku === id)!,
        room: r.name,
        x: scale(r.x + u * r.w),
        z: scale(r.z + v * r.d),
        angle,
      }
      if (style === 'walnut' && part.kind === 'sofa') part.color = '#d5b8a4'
      if (fits(part, r) && !clash(part, items)) items.push(part)
    }
    if (/客厅|起居/.test(r.name)) {
      add('rug', 0.5, 0.57, 90)
      add('sofa', 0.81, 0.56, 90)
      add('table', 0.43, 0.56, 90)
      add('tv', 0.08, 0.56, 270)
      add('plant', 0.16, 0.87)
      add('chest', 0.1, 0.16, 270)
      add('lamp', 0.5, 0.5)
    } else if (/卧|儿童|客房/.test(r.name)) {
      add('bed', 0.59, 0.6, 90)
      add('shelf', 0.29, 0.1)
      add('lamp', 0.5, 0.5)
    } else if (/餐厅/.test(r.name)) {
      add('desk', 0.52, 0.5)
      for (const u of [0.41, 0.62]) {
        add('chair', u, 0.15)
        add('chair', u, 0.85, 180)
      }
    } else if (/书房|多功能/.test(r.name)) {
      add('desk', 0.5, 0.24)
      add('chair', 0.5, 0.55, 180)
      add('shelf', 0.5, 0.87)
    } else if (/阳台|花园/.test(r.name)) {
      add('plant', 0.2, 0.3)
      add('chair', 0.65, 0.5)
      add('plant', 0.85, 0.7)
    } else if(/厨房/.test(r.name)){
 add('mkitchen',.57,.24); add('mfridge',.86,.74);add('lamp',.5,.5)
 }else if(/衣帽/.test(r.name)){
      add('other', 0.52, 0.27)
      add('lamp', 0.5, 0.5)
    }else if(/卫/.test(r.name)){add('mtoilet',.24,.24);add('mshower',.76,.3);add('mvanity',.35,.8);add('lamp',.5,.5)}
  }
  return {
    ...p,
    items,
    finishes: Object.fromEntries(
      p.rooms.map((r) => [
        r.name,
        { floor: /厨|卫|阳台/.test(r.name) ? 'tile' : style, paint: style === 'walnut' ? 'sand' : 'white' },
      ]),
    ),
  }
}
export function layoutOf(p: Design): Layout {
  return {
    ...buildStructure(p),
    custom: p,
    rooms: p.rooms.map((r) => ({ ...r, material: p.finishes[r.name]?.floor || 'oak' })),
    design: p,
  }
}
export function extent(p: Piece) {
  return p.angle % 180 ? [p.d, p.w] : [p.w, p.d]
}
export function fits(p: Piece, r: CustomPlan['rooms'][number]) {
  const [w, d] = extent(p)
  return (
    p.x >= r.x + w / 2 - 0.001 &&
    p.x <= r.x + r.w - w / 2 + 0.001 &&
    p.z >= r.z + d / 2 - 0.001 &&
    p.z <= r.z + r.d - d / 2 + 0.001
  )
}
export function clash(p: Piece, all: Piece[]) {
  if (['rug', 'light', 'camera', 'sensor', 'switch', 'ac', 'curtain', 'lock'].includes(p.kind)) return false
  const [w, d] = extent(p)
  return all.some((v) => {
    if (v === p || ['rug', 'light', 'camera', 'sensor', 'switch', 'ac', 'curtain', 'lock'].includes(v.kind))
      return false
    const [a, b] = extent(v)
    return Math.abs(v.x - p.x) < (w + a) / 2 - 0.003 && Math.abs(v.z - p.z) < (d + b) / 2 - 0.003
  })
}
export function estimate(p: Design) {
  const shape = buildStructure(p)
  const rows = p.rooms.flatMap((r) => {
    if (!billable(p, r.name)) return []
    const f = p.finishes[r.name]
    return [
      [f?.floor, r.w * r.d],
      [f?.paint, exposedArea(r, shape)],
    ].flatMap(([id, n]) => {
      const key = String(id)
      if (!finishes[key]?.[2]) return []
      const rate = p.rates[key] ?? finishes[key][2]
      return [
        {
          name: finishes[key][0],
          room: r.name,
          qty: scale(Number(n)),
          amount: Math.round(+n * rate),
          rate,
          key,
        },
      ]
    })
  })
  const hard = rows.reduce((s, r) => s + r.amount, 0) + (p.rates.extra || 0)+extras(p)
  const included = p.items.filter((i) => billable(p, i.room))
  const soft = included.reduce((s, x) => s + (x.price ?? 0), 0)
  return { hard, soft, rows, total: soft + hard, unpriced: included.filter((i) => i.price === null).length }
}
