import {sampleVideo} from './sampleVideo'
import {moreKinds} from './MoreFurniture'
import { spaceKey } from './projects'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  Download,
  FolderOpen,
  ImagePlus,
  MapPin,
  MousePointer2,
  Plus,
  Save,
  ScanLine,
  SquareDashed,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import './capture.css'

type Room = { name: string; x: number; z: number; w: number; d: number }
type Item = {
  room: string
  name: string
  x: number
  z: number
  kind: string
  entityId?: string
  w?: number
  d?: number
  h?: number
  angle?: number
  color?: string
}
type Entity = { id: string; name: string; room: string; kind: string }
const domains: Record<string, string> = {
  light: 'light',
  cover: 'curtain',
  climate: 'ac',
  camera: 'camera',
  sensor: 'sensor',
  binary_sensor: 'sensor',
  media_player: 'tv',
  switch: 'switch',
  fan: 'fan',
  lock: 'lock',
  vacuum: 'vacuum',
}
function readEntities(input: any): Entity[] {
  const rows = Array.isArray(input) ? input : input?.list || input?.devices
  if (!Array.isArray(rows)) throw Error('需要 HA 的状态数组或小栖的实体目录')
  const entries = new Map<string, Entity>()
  for (const item of rows) {
    const id = String(item?.entity_id || item?.id || '')
    const kind = domains[id.split('.')[0]]
    if (kind && /^[a-z_]+\.[a-z0-9_]+$/.test(id))
      entries.set(id, {
        id,
        kind,
        name: String(item.name || item.attributes?.friendly_name || id).slice(0, 80),
        room: String(item.room || ''),
      })
  }
  if (!entries.size) throw Error('没有识别到可匹配的实体')
  return [...entries.values()]
}
type Opening = {
  room: string
  x: number
  z: number
  w: number
  kind: 'door' | 'window'
  axis: 'x' | 'z'
}
export type CustomPlan = {
  name: string
  width: number
  depth: number
  rooms: Room[]
  items: Item[]
  openings?: Opening[]
}
type Plan = CustomPlan & { openings: Opening[] }
type Media = { room: string; src: string }
type Draft = { image: string; photos: Media[]; plan: Plan }
type Point = { x: number; z: number }
const empty: Plan = { name: '我的家', width: 12.6, depth: 11.7, rooms: [], items: [], openings: [] }
const kinds: Record<string, string> = {
 ...moreKinds,
  tv: '电视或音响',
  fan: '风扇或净化器',
  lock: '门锁',
  vacuum: '扫拖机器人',
  switch: '智能开关',
  light: '智能灯',
  sensor: '传感器',
  camera: '摄像头',
  ac: '空调',
  curtain: '窗帘',
  sofa: '沙发',
  bed: '床',
  table: '桌子',
  chair: '椅子',
  cabinet: '柜子',
  plant: '绿植',
  other: '其他',
}
const fixed = (n: number) => Math.round(n * 100) / 100
const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max))
const clean = (s: unknown) => (typeof s === 'string' ? s.trim().slice(0, 40) : '')
const inside = (p: Point, r: Room) =>
  p.x >= r.x - 0.01 && p.x <= r.x + r.w + 0.01 && p.z >= r.z - 0.01 && p.z <= r.z + r.d + 0.01
function opening(
  room: Room,
  p: Point,
  kind: Opening['kind'],
  width = kind === 'door' ? 0.9 : 1.5,
): Opening {
  const x = room.x,
    z = room.z,
    x2 = x + room.w,
    z2 = z + room.d
  const edgeX = Math.abs(x - p.x) < Math.abs(x2 - p.x) ? x : x2
  const edgeZ = Math.abs(z - p.z) < Math.abs(z2 - p.z) ? z : z2
  const alongX = Math.abs(edgeZ - p.z) < Math.abs(edgeX - p.x)
  const w = Math.min(width, alongX ? room.w : room.d)
  return {
    room: room.name,
    kind,
    w: fixed(w),
    axis: alongX ? 'x' : 'z',
    x: fixed(alongX ? x + w / 2 + clamp(p.x - x - w / 2, room.w - w) : edgeX),
    z: fixed(alongX ? edgeZ : z + w / 2 + clamp(p.z - z - w / 2, room.d - w)),
  }
}
function normalize(model: Plan, base: Plan): Plan {
  const rooms: Room[] = [],
    items: Item[] = [],
    openings: Opening[] = []
  for (const r of model.rooms) {
    const name = clean(r?.name)
    if (!name || rooms.some((v) => v.name === name) || ![r.x, r.z, r.w, r.d].every(Number.isFinite))
      continue
    const x = fixed(clamp(r.x, base.width)),
      z = fixed(clamp(r.z, base.depth))
    const w = fixed(Math.min(r.w, base.width - x)),
      d = fixed(Math.min(r.d, base.depth - z))
    if (w >= 0.2 && d >= 0.2) rooms.push({ name, x, z, w, d })
  }
  if (!rooms.length) throw Error('没有找到可用房间，请调整平面图或手动框选。')
  for (const p of model.items ?? []) {
    const room = rooms.find((r) => r.name === clean(p?.room))
    if (!room || !clean(p.name) || !Number.isFinite(p.x) || !Number.isFinite(p.z) || !inside(p, room))
      continue
    items.push({
      w: p.w,
      d: p.d,
      h: p.h,
      angle: [0, 90, 180, 270].includes(p.angle || 0) ? p.angle : 0,
      color: p.color,
      room: room.name,
      name: clean(p.name),
      kind: Object.hasOwn(kinds, p.kind) ? p.kind : 'other',
      x: fixed(p.x),
      z: fixed(p.z),
    })
  }
  for (const o of model.openings ?? []) {
    const room = rooms.find((r) => r.name === clean(o?.room))
    if (
      room &&
      ['door', 'window'].includes(o.kind) &&
      Number.isFinite(o.x) &&
      Number.isFinite(o.z) &&
      Number.isFinite(o.w) &&
      o.w > 0.1
    )
      openings.push(opening(room, o, o.kind, o.w))
  }
  return { ...base, rooms, items, openings }
}
function frame(source: CanvasImageSource, w: number, h: number, size: number) {
  const c = document.createElement('canvas'),
    scale = Math.min(1, size / Math.max(w, h))
  c.width = Math.max(1, Math.round(w * scale))
  c.height = Math.max(1, Math.round(h * scale))
  const ctx = c.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(source, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.87)
}
async function images(file: File, max: number, limit: number): Promise<string[]> {
  if (file.type.startsWith('image/')) {
    const img = await createImageBitmap(file)
    try {
      return [frame(img, img.width, img.height, max)]
    } finally {
      img.close()
    }
  }
  return sampleVideo(file,max,limit)
}
async function draft(action: 'save' | 'load' | 'clear', value?: Draft) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(spaceKey === 'qj.' ? 'qijing-capture' : 'capture-' + spaceKey, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('draft')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(Error('浏览器无法打开本地草稿'))
  })
  return new Promise<Draft | undefined>((resolve, reject) => {
    const tx = db.transaction('draft', action === 'load' ? 'readonly' : 'readwrite')
    const store = tx.objectStore('draft')
    const op =
      action === 'save'
        ? store.put(value, 'current')
        : action === 'clear'
          ? store.delete('current')
          : store.get('current')
    tx.oncomplete = () => {
      db.close()
      resolve(action === 'load' ? op.result : undefined)
    }
    tx.onabort = () => {
      db.close()
      reject(Error('草稿存取失败，请检查浏览器存储权限和可用空间'))
    }
  })
}
export default function Capture({
  journey,
  projectName,
  active = true,
  onClose,
  onPreview,
}: {
  journey?: 'buy' | 'live'
  projectName?: string
  active?: boolean
  onClose: () => void
  onPreview: (plan: CustomPlan) => void
}) {
  const [p, set] = useState<Plan>({ ...empty, name: projectName?.trim() || empty.name })
  const [measuring, measure] = useState(false)
  const [refLine, reference] = useState<{ a: Point; b: Point } | null>(null)
  const [metres, realLength] = useState('')
  const [image, show] = useState(''),
    [photos, album] = useState<Media[]>([])
  const [mode, edit] = useState<'room' | 'item' | 'door' | 'window'>('room')
  const [room, choose] = useState(''),
    [next, label] = useState('客厅'),
    [kind, select] = useState('light'),
    [item, title] = useState('')
  const [tab, go] = useState(0),
    [busy, work] = useState(''),
    [notice, note] = useState(''),
    [vision, configure] = useState<{ enabled: boolean; origin?: string; model?: string }>({
      enabled: false,
    })
  const [start, begin] = useState<Point | null>(null),
    [cursor, point] = useState<Point | null>(null)
  const [history, remember] = useState<Plan[]>([])
  const [size, resize] = useState([String(p.width), String(p.depth)])
  const [hasDraft, saved] = useState(false)
  const [catalog, inventory] = useState<Entity[]>([])
  const importEntities = useRef<HTMLInputElement>(null)
  function pair(items: Item[], list: Entity[]) {
    const used = new Set(items.map((v) => v.entityId))
    let count = 0
    const result = items.map((v) => {
      if (v.entityId) return v
      const options = list.filter(
        (d) =>
          d.kind === v.kind &&
          !used.has(d.id) &&
          (!d.room || d.room === v.room) &&
          (d.name === v.name || d.name === v.room + v.name || v.name === v.room + d.name),
      )
      if (options.length !== 1) return v
      used.add(options[0].id)
      count++
      return { ...v, entityId: options[0].id }
    })
    if (count) commit({ ...p, items: result })
    note('已读取 ' + list.length + ' 个实体，新增匹配 ' + count + ' 个。请核对点位。')
  }
  const [ratio, aspect] = useState(1.25)
  const board = useRef<HTMLDivElement>(null),
    pick = useRef<HTMLInputElement>(null),
    upload = useRef<HTMLInputElement>(null),
    controller = useRef<AbortController | null>(null)
  useEffect(() => {
    fetch('/api/vision')
      .then((r) => r.json())
      .then(configure)
      .catch(() => {})
    draft('load')
      .then((d) => saved(!!d))
      .catch(() => {})
    const key = (e: KeyboardEvent) => {
      if (!active) return
      if (e.key === 'Escape') {
        e.stopImmediatePropagation()
        if (controller.current) controller.current.abort()
        else onClose()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      controller.current?.abort()
    }
  }, [active])
  async function task(name: string, fn: () => Promise<void>) {
    if (busy) return
    work(name)
    note('')
    try {
      await fn()
    } catch (e) {
      note(e instanceof Error ? e.message : '操作失败，请重试')
    } finally {
      work('')
    }
  }
  function commit(plan: Plan) {
    remember((h) => [...h.slice(-15), p])
    set(plan)
    if (!plan.rooms.some((r) => r.name === room)) choose(plan.rooms[0]?.name || '')
    note('')
  }
  function load(d: Draft) {
    measure(false)
    reference(null)
    realLength('')
    note('')
    show(d.image)
    album(d.photos)
    set(d.plan)
    remember([])
    choose(d.plan.rooms[0]?.name || '')
    resize([String(d.plan.width), String(d.plan.depth)])
    go(0)
    edit('room')
  }
  async function importPlan(file?: File) {
    if (!file) return
    if (image && !window.confirm('替换户型图将清空当前标注和照片。已保存的草稿不会改变。继续吗？')) return
    await task('读取户型图', async () => {
      const [src] = await images(file, 2200, 1)
      load({ plan: { ...empty, name: p.name }, image: src, photos: [] })
      note('请先核对整张图片的宽和深，再框选房间。')
    })
  }
  const coords = (ev: PointerEvent): Point => {
    const b = board.current!.getBoundingClientRect()
    return {
      x: fixed(clamp((ev.clientX - b.left) / b.width, 1) * p.width),
      z: fixed(clamp((ev.clientY - b.top) / b.height, 1) * p.depth),
    }
  }
  function finish(ev: PointerEvent) {
    if (!start || busy) return
    begin(null)
    point(null)
    const end = coords(ev)
    if (measuring) {
      if (Math.hypot((end.x - start.x) / p.width, (end.z - start.z) / p.depth) < 0.04)
        return note('请沿已知长度画一条更长的线。')
      reference({ a: start, b: end })
      note('')
      return
    }
    if (mode === 'room') {
      const name = clean(next)
      if (!name || p.rooms.some((r) => r.name === name)) return note('请填写不重复的房间名称。')
      const w = fixed(Math.abs(end.x - start.x)),
        d = fixed(Math.abs(end.z - start.z))
      if (w < 0.2 || d < 0.2) return note('请按住并拖动，画出至少 20 厘米宽和深的房间。')
      const align = (n: number, values: number[]) => values.find((v) => Math.abs(v - n) < 0.085) ?? n
      const xs = p.rooms.flatMap((r) => [r.x, r.x + r.w]),
        zs = p.rooms.flatMap((r) => [r.z, r.z + r.d])
      const x = align(Math.min(start.x, end.x), xs),
        z = align(Math.min(start.z, end.z), zs)
      const right = align(Math.max(start.x, end.x), xs),
        bottom = align(Math.max(start.z, end.z), zs)
      if (right - x < 0.19 || bottom - z < 0.19) return note('请扩大房间边界。')
      if (
        p.rooms.some(
          (r) =>
            Math.min(right, r.x + r.w) - Math.max(x, r.x) > 0.01 &&
            Math.min(bottom, r.z + r.d) - Math.max(z, r.z) > 0.01,
        )
      )
        return note('房间重叠了，请沿相邻房间的边缘重新框选。')
      commit({
        ...p,
        rooms: [...p.rooms, { name, x: fixed(x), z: fixed(z), w: fixed(right - x), d: fixed(bottom - z) }],
      })
      choose(name)
      label('房间 ' + (p.rooms.length + 2))
    } else {
      const r =
        p.rooms.find((r) => r.name === room && inside(end, r)) || p.rooms.find((r) => inside(end, r))
      if (!r) return note('请在已标注的房间内点击。')
      choose(r.name)
      if (mode === 'item')
        commit({
          ...p,
          items: [...p.items, { room: r.name, name: clean(item) || kinds[kind], kind, ...end }],
        })
      else commit({ ...p, openings: [...p.openings, opening(r, end, mode)] })
    }
  }
  function dimensions(values = size) {
    const [width, depth] = values.map(Number)
    if (![width, depth].every((n) => n >= 1 && n <= 200)) {
      note('宽和深需在 1 至 200 米之间')
      resize([String(p.width), String(p.depth)])
      return
    }
    if (width === p.width && depth === p.depth) return
    resize([String(width), String(depth)])
    const sx = width / p.width,
      sz = depth / p.depth
    const scale = <T extends Point>(v: T) => ({ ...v, x: fixed(v.x * sx), z: fixed(v.z * sz) })
    commit({
      ...p,
      width,
      depth,
      rooms: p.rooms.map((r) => ({ ...scale(r), w: fixed(r.w * sx), d: fixed(r.d * sz) })),
      items: p.items.map(scale),
      openings: p.openings.map((o) => ({ ...scale(o), w: fixed(o.w * (o.axis === 'x' ? sx : sz)) })),
    })
  }
  function calibrate() {
    if (!refLine) return
    const { a, b } = refLine
    const relative = Math.hypot((b.x - a.x) / p.width, (b.z - a.z) / (p.depth * ratio))
    const width = Number(metres) / relative
    if (!Number.isFinite(width) || width < 1 || width > 200 || width / ratio < 1 || width / ratio > 200)
      return note('请检查标注长度，整图尺寸应在 1 到 200 米之间。')
    dimensions([String(fixed(width)), String(fixed(width / ratio))])
    reference(null)
    measure(false)
    note('已按图像比例换算全图尺寸，可继续框选或使用 AI 识图。')
  }
  const line = measuring && (start && cursor ? { a: start, b: cursor } : refLine)
  async function infer() {
    if (
      !window.confirm(
        '将户型图、尺寸、房间标注和 ' +
          (journey === 'buy' ? 0 : photos.length) +
          ' 张实拍图发送至 ' +
          vision.origin +
          '，生成的草案将替换当前标注（可撤销）。确认发送？',
      )
    )
      return
    await task('识别空间与家具', async () => {
      const c = (controller.current = new AbortController())
      try {
        const r = await fetch('/api/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: c.signal,
          body: JSON.stringify({
            width: p.width,
            depth: p.depth,
            rooms: p.rooms,
            plan: image,
            photos: journey === 'buy' ? [] : photos,
            journey,
          }),
        })
        if (r.status === 413) throw Error('图片总量超出上限，请减少图片后重试。')
        const model = await r.json()
        if (!r.ok) throw Error(model.error || '模型识别失败')
        const result = normalize(model, p)
        commit(result)
        go(0)
        note(
          '已生成 ' +
            result.rooms.length +
            ' 个房间和 ' +
            result.items.length +
            ' 件物品。请对照原图核对，必要时可撤销。',
        )
      } catch (e) {
        if (c.signal.aborted) throw Error('已取消识别')
        throw e
      } finally {
        controller.current = null
      }
    })
  }
  function save() {
    return task('保存中', async () => {
      await draft('save', { image, plan: p, photos })
      saved(true)
      note('已保存到当前浏览器，包括户型图和实拍素材。')
    })
  }
  function json() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }))
    a.download = (p.name || '家庭') + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const box = (r: Room) => ({
    left: (100 * r.x) / p.width + '%',
    top: (100 * r.z) / p.depth + '%',
    width: (100 * r.w) / p.width + '%',
    height: (100 * r.d) / p.depth + '%',
  })
  const pos = (r: Point) => ({ left: (100 * r.x) / p.width + '%', top: (100 * r.z) / p.depth + '%' })
  const current = p.rooms.find((r) => r.name === room)
  const canPreview = image && p.rooms.length && clean(p.name) && !measuring && !busy
  const tools = [
    ['room', '画房间'],
    ['item', '放物品'],
    ['door', '加门'],
    ['window', '加窗'],
  ] as const
  return (
    <div className="cap" role="dialog" aria-modal="true" aria-label="录入我的家">
      <input
        hidden
        ref={pick}
        type="file"
        accept="image/*"
        onChange={(e) => {
          void importPlan(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        hidden
        ref={upload}
        type="file"
        multiple
        accept="image/*,video/*"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void task('在本机提取画面', async () => {
            const list = photos.slice()
            for (const file of files) {
              if (list.length >= 16) {
                note('本次最多保留 16 张照片或视频帧。')
                break
              }
              const srcs = await images(file, 1080, 16 - list.length)
              list.push(...srcs.map((src) => ({ room: room || '全屋', src })))
            }
            album(list)
          })
        }}
      />
      <div className="cap-top">
        <button title="返回" onClick={onClose}>
          <ChevronLeft size={20} />
          返回
        </button>
        <i />
        <strong>录入我的家</strong>
        <div className="cap-actions">
          {hasDraft && (
            <button
              title="打开本地草稿"
              onClick={() => {
                if (!image || confirm('用本机草稿替换当前工作区？'))
                  void task('打开草稿', async () => {
                    const d = await draft('load')
                    if (d) load(d)
                  })
              }}
            >
              <FolderOpen />
              打开草稿
            </button>
          )}
          <button disabled={!image} onClick={save}>
            <Save />
            保存草稿
          </button>
          <button className="cap-primary" disabled={!canPreview} onClick={() => onPreview(p)}>
            {journey === 'buy' ? '生成毛坯房' : journey === 'live' ? '核对空间' : '三视图预览'}
            <ArrowRight />
          </button>
        </div>
      </div>
      <div className="cap-body">
        <div className="cap-stage">
          <div className="cap-toolbar">
            <span>{image ? p.name : '户型底图'}</span>
            {image && (
              <button onClick={() => pick.current?.click()}>
                <ImagePlus />
                换图
              </button>
            )}
            <button
              disabled={!history.length}
              onClick={() => {
                const prev = history.at(-1)!
                set(prev)
                remember((h) => h.slice(0, -1))
                choose(prev.rooms[0]?.name || '')
                resize([String(prev.width), String(prev.depth)])
                note('已撤销')
              }}
            >
              <Undo2 />
              撤销
            </button>
            <button disabled={!canPreview} onClick={json}>
              <Download />
              导出 JSON
            </button>
          </div>
          <div
            className="cap-work"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void importPlan(e.dataTransfer.files[0])
            }}
          >
            {image ? (
              <div
                className="cap-paper"
                ref={board}
                style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 100 + 'cqh)' }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  begin(coords(e))
                  point(coords(e))
                }}
                onPointerMove={(e) => {
                  if (start) point(coords(e))
                }}
                onPointerUp={finish}
                onPointerCancel={() => {
                  begin(null)
                  point(null)
                }}
              >
                <img
                  src={image}
                  alt="上传的户型图"
                  draggable={false}
                  onLoad={(e) => aspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
                />
                {p.rooms.map((r) => (
                  <div
                    key={r.name}
                    style={box(r)}
                    className={'cap-rect ' + (r.name === room ? 'cap-selected' : '')}
                  >
                    <span>{r.name}</span>
                  </div>
                ))}
                {p.items.map((v, i) => (
                  <span key={i} className="cap-marker" style={pos(v)}>
                    {v.name[0]}
                  </span>
                ))}
                {p.openings.map((o, i) => (
                  <b
                    key={i}
                    className={'cap-opening ' + o.kind}
                    style={{
                      ...pos(o),
                      width: o.axis === 'x' ? (o.w / p.width) * 100 + '%' : 5,
                      height: o.axis === 'z' ? (o.w / p.depth) * 100 + '%' : 5,
                    }}
                  />
                ))}
                {line && (
                  <svg
                    className="cap-ruler"
                    width="100%"
                    height="100%"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      pointerEvents: 'none',
                      zIndex: 6,
                    }}
                  >
                    <line
                      x1={pos(line.a).left}
                      x2={pos(line.b).left}
                      y1={pos(line.a).top}
                      y2={pos(line.b).top}
                      stroke="#11684e"
                      strokeWidth={4}
                    />
                    {[line.a, line.b].map((a, i) => (
                      <circle
                        key={i}
                        cx={pos(a).left}
                        cy={pos(a).top}
                        r={6}
                        fill="#fff"
                        stroke="#11684e"
                        strokeWidth={3}
                      />
                    ))}
                  </svg>
                )}
                {!measuring && start && cursor && mode === 'room' && (
                  <div
                    className="cap-rect cap-drawing"
                    style={box({
                      name: '',
                      x: Math.min(start.x, cursor.x),
                      z: Math.min(start.z, cursor.z),
                      w: Math.abs(cursor.x - start.x),
                      d: Math.abs(cursor.z - start.z),
                    })}
                  />
                )}
              </div>
            ) : (
              <div className="cap-empty">
                <div>
                  <ScanLine size={47} strokeWidth={1.4} />
                </div>
                <h2>从一张户型图开始</h2>
                <p>
                  拖入平面图，或选择本机图片。
                  <br />
                  建议裁去页边说明，保留整套户型。
                </p>
                <button className="cap-primary" onClick={() => pick.current?.click()}>
                  <ImagePlus />
                  选择户型图
                </button>
                <button
                  onClick={() =>
                    task('读取示例', async () => {
                      const r = await fetch('/plan.png')
                      const file = new File([await r.blob()], 'sample.png', { type: 'image/png' })
                      const [src] = await images(file, 2200, 1)
                      load({
                        image: src,
                        photos: [],
                        plan: {
                          ...empty,
                          width: 23.1,
                          depth: 19.95,
                          name: projectName?.trim() || '光谷 · 临摹草图',
                        },
                      })
                      note('示例保留了图纸外围标注，按整张图宽深换算。请在墙体内缘框选。')
                    })
                  }
                >
                  使用示例底图
                </button>
              </div>
            )}
          </div>
          <div className="cap-bottom">
            <MousePointer2 />
            {measuring
              ? '沿一条已知尺寸从头拖到尾，输入实际长度'
              : image
                ? mode === 'room'
                  ? '按住并拖动，沿内墙框出房间'
                  : mode === 'item'
                    ? '点击房间内部，放置选中的物品'
                    : '点击房间内靠近墙面的位置，开口将吸附到最近的墙'
                : '图片默认只在本机处理'}
            <span>
              {p.rooms.length} 个房间 · {p.items.length} 件物品
            </span>
          </div>
        </div>
        <section className="cap-aside">
          <div className="cap-tabs">
            <button className={!tab ? 'cap-active' : ''} onClick={() => go(0)}>
              <SquareDashed />
              平面标注
            </button>
            <button className={tab === 1 ? 'cap-active' : ''} disabled={measuring} onClick={() => go(1)}>
              <Camera />
              {journey === 'buy' ? 'AI 读图' : '实景采集'}
            </button>
            <button className={tab === 2 ? 'cap-active' : ''} disabled={measuring} onClick={() => go(2)}>
              设备匹配
            </button>
          </div>
          <div className="cap-content">
            {!tab ? (
              <>
                <label>
                  家庭名称
                  <input
                    maxLength={36}
                    value={p.name}
                    onChange={(e) => set({ ...p, name: e.target.value })}
                  />
                </label>
                <div className="cap-dims">
                  {size.map((v, i) => (
                    <label key={i}>
                      {i ? '全图进深（米）' : '全图宽度（米）'}
                      <input
                        type="number"
                        min="1"
                        max="200"
                        step=".01"
                        value={v}
                        disabled={measuring}
                        onBlur={() => dimensions()}
                        onChange={(e) => resize(size.map((s, j) => (j === i ? e.target.value : s)))}
                      />
                    </label>
                  ))}
                </div>
                {image && (
                  <button
                    className="cap-link"
                    onClick={() => {
                      measure(!measuring)
                      reference(null)
                      note('')
                    }}
                  >
                    {measuring ? '取消校准' : '用一条已知尺寸校准'}
                  </button>
                )}
                {measuring ? (
                  <>
                    <p>请在图纸上拖出标注线，输入实际长度。横纵比例不一致时请分别填写全图宽深。</p>
                    <label>
                      标注实际长度（米）
                      <input
                        type="number"
                        step=".01"
                        min=".01"
                        value={metres}
                        onChange={(e) => realLength(e.target.value)}
                      />
                    </label>
                    <button
                      className="cap-primary"
                      disabled={!refLine || !Number(metres)}
                      onClick={calibrate}
                    >
                      应用比例
                    </button>
                  </>
                ) : (
                  <p>填写整张图的宽和深，包括留白。靠近已有房间的边缘时会自动对齐。</p>
                )}
                {image && !measuring && journey && (
                  <button className="cap-link" onClick={() => go(1)}>
                    {journey === 'buy' ? '下一步 · AI 读图' : '下一步 · 添加全屋视频'}
                    <ArrowRight />
                  </button>
                )}
                <div className="cap-divider" />
                <div className="cap-mode">
                  {tools
                    .filter(([id]) => journey !== 'buy' || id !== 'item')
                    .map(([id, text]) => (
                      <button
                        key={id}
                        disabled={id !== 'room' && !p.rooms.length}
                        className={mode === id ? 'cap-active' : ''}
                        onClick={() => edit(id)}
                      >
                        {text}
                      </button>
                    ))}
                </div>
                {mode === 'room' && (
                  <label>
                    下一个房间
                    <input
                      value={next}
                      maxLength={32}
                      onChange={(e) => label(e.target.value)}
                      placeholder="输入房间名再框选"
                    />
                  </label>
                )}
                {mode === 'item' && (
                  <>
                    <label>
                      物品类型
                      <select value={kind} onChange={(e) => select(e.target.value)}>
                        {Object.entries(kinds).map(([k, n]) => (
                          <option key={k} value={k}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      物品名称
                      <input
                        value={item}
                        maxLength={30}
                        onChange={(e) => title(e.target.value)}
                        placeholder={kinds[kind]}
                      />
                    </label>
                  </>
                )}
                {!p.rooms.length ? (
                  <p>
                    先在图上框选房间，或切换到「{journey === 'buy' ? 'AI 读图' : '实景采集'}」生成草图。
                  </p>
                ) : (
                  <>
                    <h3>已标注房间 · {p.rooms.length}</h3>
                    {p.rooms.map((r) => (
                      <div key={r.name} className={'cap-line ' + (r.name === room ? 'cap-current' : '')}>
                        <button onClick={() => choose(r.name)}>
                          <MapPin />
                          {r.name}
                          <small>
                            {r.w} × {r.d} m
                          </small>
                        </button>
                        <button
                          title={'移除' + r.name}
                          onClick={() =>
                            commit({
                              ...p,
                              rooms: p.rooms.filter((v) => v !== r),
                              items: p.items.filter((v) => v.room !== r.name),
                              openings: p.openings.filter((v) => v.room !== r.name),
                            })
                          }
                        >
                          <X />
                        </button>
                      </div>
                    ))}
                    {current && (
                      <>
                        <h3>{room} · 物品与门窗</h3>
                        {p.items
                          .filter((v) => v.room === room)
                          .map((v, i) => (
                            <div key={i} className="cap-line">
                              {v.name}
                              <button
                                title="移除物品"
                                onClick={() => commit({ ...p, items: p.items.filter((a) => a !== v) })}
                              >
                                <X />
                              </button>
                            </div>
                          ))}
                        {p.openings
                          .filter((v) => v.room === room)
                          .map((v, i) => (
                            <div key={i} className="cap-line">
                              {v.kind === 'door' ? '门' : '窗'} · {v.w} m
                              <button
                                title="移除门窗"
                                onClick={() =>
                                  commit({ ...p, openings: p.openings.filter((a) => a !== v) })
                                }
                              >
                                <X />
                              </button>
                            </div>
                          ))}
                        <button className="cap-link" onClick={() => go(1)}>
                          <Camera />
                          补充实景
                        </button>
                      </>
                    )}
                  </>
                )}
              </>
            ) : tab === 2 ? (
              <>
                <h3>匹配 Home Assistant</h3>
                <p>
                  导入 HA 状态 JSON，只在本机读取名称、房间和实体
                  ID。按类型和名称匹配后请复核。不会控制真实设备。
                </p>
                <input
                  ref={importEntities}
                  type="file"
                  accept=".json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f)
                      void task('读取设备', async () => {
                        if (f.size > 25000000) throw Error('请导入小于 25 MB 的清单')
                        const list = readEntities(JSON.parse(await f.text()))
                        inventory(list)
                        pair(p.items, list)
                      })
                  }}
                />
                <button className="cap-primary" onClick={() => importEntities.current?.click()}>
                  导入实体清单
                </button>
                <button
                  className="cap-link"
                  onClick={() =>
                    task('读取样板清单', async () => {
                      const list = readEntities(await (await fetch('/devices.json')).json())
                      inventory(list)
                      pair(p.items, list)
                    })
                  }
                >
                  使用样板清单
                </button>
                <div className="cap-divider" />
                <p>
                  已匹配 {p.items.filter((v) => v.entityId).length} 个点位。可用“导出 JSON”保存对应关系。
                </p>
                {!p.items.some((v) => Object.values(domains).includes(v.kind)) && (
                  <p>请先在平面标注中放置智能设备，或从实拍素材生成草图。</p>
                )}
                {p.items.map((v, i) =>
                  !Object.values(domains).includes(v.kind) ? null : (
                    <label key={i}>
                      {v.room} · {v.name}
                      <select
                        value={v.entityId || ''}
                        onChange={(e) =>
                          commit({
                            ...p,
                            items: p.items.map((it, j) =>
                              i === j ? { ...it, entityId: e.target.value || undefined } : it,
                            ),
                          })
                        }
                      >
                        <option value="">未匹配</option>
                        {v.entityId && !catalog.some((d) => d.id === v.entityId) && (
                          <option value={v.entityId}>{v.entityId}</option>
                        )}
                        {catalog
                          .filter((d) => d.kind === v.kind)
                          .map((d) => (
                            <option
                              key={d.id}
                              value={d.id}
                              disabled={p.items.some((it) => it !== v && it.entityId === d.id)}
                            >
                              {d.name} · {d.id}
                            </option>
                          ))}
                      </select>
                    </label>
                  ),
                )}
              </>
            ) : (
              <>
                {journey === 'buy' ? (
                  <p>上传户型图并校准全图宽深，交给 Astra 提取房间、门窗和墙体，忽略售楼图里的陈设。</p>
                ) : (
                  <>
                    <h3>分房间采集</h3>
                    <p>
                      从门口向内拍摄，沿墙慢慢转一圈。全屋视频按时长在本机等距取 4 至 16
                      帧，也可以逐个房间添加照片，总计最多 16 帧。
                    </p>
                    <label>
                      素材所属区域
                      <select value={room} onChange={(e) => choose(e.target.value)}>
                        <option value="">全屋 · 暂未分区</option>
                        {p.rooms.map((r) => (
                          <option key={r.name}>{r.name}</option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="cap-upload"
                      disabled={!image || photos.length >= 16}
                      onClick={() => upload.current?.click()}
                    >
                      <Plus />
                      {image ? '添加照片或视频' : '请先选择户型图'}
                    </button>
                    <p>已选 {photos.length} / 16 张。仅保留采样帧，不保存视频。</p>
                    <div className="cap-photos">
                      {photos.map((v, i) => (
                        <div key={i}>
                          <img src={v.src} alt={v.room} />
                          <small>{v.room}</small>
                          <button title="移除画面" onClick={() => album(photos.filter((a) => a !== v))}>
                            <X />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <div className="cap-divider" />
                <h3>视觉模型</h3>
                <p>
                  {vision.enabled
                    ? '已连接配置 ' +
                      vision.model +
                      '。只有确认后才会发送底图、标注和实拍图至 ' +
                      vision.origin +
                      '。'
                    : '未配置模型，仍可在平面图上手动标注。请在服务端配置 VISION_BASE_URL 和 VISION_MODEL，详情见 CAPTURE.md。'}
                </p>
                <button className="cap-primary" disabled={!vision.enabled || !image} onClick={infer}>
                  <Sparkles />
                  生成家庭草图
                </button>
              </>
            )}
            {hasDraft && (
              <button
                className="cap-delete"
                onClick={() => {
                  if (confirm('删除浏览器中的本地草稿？当前工作区仍保留。'))
                    void task('删除草稿', async () => {
                      await draft('clear')
                      saved(false)
                      note('本地草稿已删除')
                    })
                }}
              >
                <Trash2 />
                删除本机草稿
              </button>
            )}
          </div>
        </section>
      </div>
      {notice && (
        <button role="status" className="cap-toast" onClick={() => note('')}>
          <Check />
          {notice}
          <X />
        </button>
      )}
      {busy && (
        <div className="cap-busy">
          {busy}…{controller.current && <button onClick={() => controller.current?.abort()}>取消</button>}
        </div>
      )}
    </div>
  )
}
