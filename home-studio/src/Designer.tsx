import { useState, useRef, useEffect, useMemo, lazy, Suspense } from 'react'
import {
  House,
  Sun,
  Moon,
  Box,
  Boxes,
  LayoutDashboard,
  Layers3,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  ScanLine,
  ChevronRight,
  Camera,
  Grid2X2,
  Plus,
  Armchair,
  Palette,
  ReceiptText,
  Radio,
  Move,
  Undo2,
  Redo2,
  Save,
  Sparkles,
  Trash2,
  RotateCw,
  Download,
  X,
  Eye,
  Clock3,
  FolderOpen,
  Check,
  CloudUpload,
  RefreshCw,
  Lightbulb,
  BedDouble,
  Table2,
  Flower2,
  BookOpen,
  Square,
  Blinds,
  ChevronDown,
  Settings2,
  Sunset,
  PanelsTopLeft,
  type LucideIcon,
} from 'lucide-react'
import { Viewer } from './Viewer'
import { Preview } from './Preview'
import { type CustomPlan } from './Capture'
import {
  products,
  smart,
  extent,
  clash,
  estimate,
  layoutOf,
  finishes,
  fits,
  fromPlan,
  example,
  furnished,
  product,
  wood,
  paint,
  money,
  scale,
  type Piece,
  type Product,
  type Design,
} from './design'
import { sample, customDevices, type Device, type Mode, X as fromX, Z } from './plan'
import { symbols, label } from './devices'
import './designer.css'
import './workspace.css'
import { Welcome, Manager } from './ProjectCenter'
import { getLibrary, read, persist, createEntry, checkpoint, type Entry, type Library } from './projects'
import { partition, resizeRoom, billable, suggestPartition } from './geometry'
import { StructurePanel, BudgetScope } from './StructurePanel'
const Capture = lazy(() => import('./Capture'))
const routes = [
  ['2D 平面', LayoutDashboard],
  ['2.5D 轴测', Boxes],
  ['3D 漫游', Box],
] as const
const modes = [
  ['空间', Grid2X2],
  ['硬装', Palette],
  ['家具', Armchair],
  ['预算', ReceiptText],
  ['设备', Radio],
] as const
const icon: Record<string, LucideIcon> = {
  sofa: Armchair,
  bed: BedDouble,
  table: Table2,
  plant: Flower2,
  rug: Square,
  chair: Armchair,
  cabinet: BookOpen,
  other: Box,
  ac: PanelsTopLeft,
  ...symbols,
}
const refPage =
  'https://www.ikea.cn/cn/zh/rooms/living-room/gallery/a-japandi-living-room-with-colours-and-materials-inspired-by-nature-pub1fcc705e'
const types: Record<string, string> = {
  sofa: '沙发',
  bed: '床',
  table: '桌几',
  plant: '绿植',
  chair: '椅子',
  rug: '地毯',
  cabinet: '收纳柜',
  other: '定制柜',
  ac: '空调',
  light: '灯具',
  tv: '电视',
  fan: '净化器',
  sensor: '传感器',
  camera: '摄像头',
  curtain: '窗帘',
  switch: '开关',
  lock: '门锁',
  vacuum: '扫地机',
}
const emptyEvents: Device[] = []
function saveFile(name: string, data: Blob | string) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(
    typeof data === 'string' ? new Blob([data], { type: 'application/json' }) : data,
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
async function post(path: string, body: unknown) {
  const result = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!result.ok) throw Error((await result.json().catch(() => ({}))).error || '请求未完成')
  return result.json()
}
function Numeric({
  name,
  value,
  change,
  min = 0,
  max = 10000000,
  step = 0.01,
}: {
  name: string
  value: number | null
  change: (v: number) => void
  min?: number
  max?: number
  step?: number
}) {
  return (
    <label>
      {name}
      <input
        type="number"
        placeholder="待报价"
        min={min}
        max={max}
        step={step}
        key={String(value)}
        defaultValue={value ?? ''}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const n = e.target.valueAsNumber
          e.target.value = String(value ?? '')
          if (Number.isFinite(n) && n >= min && n <= max && n !== value) change(n)
        }}
      />
    </label>
  )
}
function ProductFields({ item, set }: { item: Product; set: (change: Partial<Product>) => void }) {
  return (
    <>
      <div className="ed-pair">
        <label>
          商品名称
          <input maxLength={46} value={item.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <Numeric
          name="单价（元）"
          value={item.price}
          change={(price) => set({ price, source: undefined, at: undefined })}
        />
      </div>
      <div className="ed-trio">
        {(['w', 'd', 'h'] as const).map((k, i) => (
          <Numeric
            key={k}
            name={['宽 m', '深 m', '高 m'][i]}
            value={item[k]}
            min={0.01}
            max={8}
            change={(v) => set({ [k]: v })}
          />
        ))}
      </div>
      <div className="ed-pair">
        <label>
          品类
          <select value={item.kind} onChange={(e) => set({ kind: e.target.value })}>
            {Object.entries(types).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          主色
          <input type="color" value={item.color} onChange={(e) => set({ color: e.target.value })} />
        </label>
      </div>
    </>
  )
}
function lookForSpace(item: Piece, r: CustomPlan['rooms'][number], items: Piece[]) {
  const [w, d] = extent(item)
  const options: Piece[] = []
  for (let x = r.x + w / 2 + 0.05; x < r.x + r.w - w / 2; x += 0.15)
    for (let z = r.z + d / 2 + 0.05; z < r.z + r.d - d / 2; z += 0.15) {
      const p = { ...item, x: scale(x), z: scale(z) }
      if (!clash(p, items)) options.push(p)
      if (options.length > 500) break
    }
  return options.sort(
    (a, b) => Math.hypot(a.x - item.x, a.z - item.z) - Math.hypot(b.x - item.x, b.z - item.z),
  )[0]
}
export function Designer() {
  const isMap = location.search.includes('map')
  const [night, theme] = useState(() => read('dark', false))
  const [stage, go] = useState<'home' | 'buy' | 'live' | 'map'>(isMap ? 'map' : 'home')
  const [project, setProject] = useState<Design>(() => example())
  const [saved, store] = useState<Library>(getLibrary)
  const [activeId, setActive] = useState('')
  const active = saved[activeId]
  const [nameDraft, setNameDraft] = useState('')
  const [searchTerm, lookUp] = useState('')
  const [saveError, setError] = useState(false)
  const [guidance, guide] = useState(true)
  const [bare, setBare] = useState(false)
  const [snap, setSnap] = useState(true)
  const [focusSide, mark] = useState<import('./geometry').Side>()

  const [sourceKey, newKey] = useState(0)
  const [history, undoList] = useState<Design[]>([]),
    [future, redoList] = useState<Design[]>([])
  const [mode, view] = useState<Mode>(1),
    [tab, panel] = useState(0)
  const [room, choose] = useState('客厅'),
    [idx, pick] = useState(-1)
  const [light, time] = useState('日间'),
    [notice, note] = useState('')
  const [modal, open] = useState(''),
    [journey, route] = useState<'buy' | 'live'>('buy')
  const [loaded, load] = useState(false)
  const [busy, wait] = useState('')
  const [text, type] = useState(''),
    [image, file] = useState(''),
    [draft, edit] = useState<Product>(),
    [notes, annotate] = useState('')
  const [category, categoryTo] = useState(0)
  const [shelf, setShelf] = useState<Product[]>(() => read('shelf', []))
  const [quotes, setQuotes] = useState<Record<string, { price: number; url: string; at: string }>>(() =>
    read('quotes', {}),
  )
  const [style, describe] = useState('原木与浅色织物，尽量留出舒适的活动空间')
  const [readings, setReadings] = useState<Device[]>([])
  const [preview, setPreview] = useState<Record<string, number>>({})
  const [mounted, ready] = useState(!isMap)
  const [walk, setWalk] = useState(false)
  useEffect(() => {
    mark(undefined)
  }, [room, tab])
  const timer = useRef(0)
  const isHome = stage === 'home'
  const current = project.rooms.find((r) => r.name === room) || project.rooms[0]
  const item = project.items[idx]
  const layout = useMemo(
    () => (isHome ? (bare ? layoutOf(example()) : sample) : layoutOf(project)),
    [
      isHome,
      bare,
      project.rooms,
      project.items,
      project.finishes,
      project.structure,
      project.original,
      project.openings,
      project.name,
    ],
  )
  const costs = useMemo(() => estimate(project), [project])
  const library = [...shelf, ...products].map((p) =>
    quotes[p.sku]
      ? { ...p, source: quotes[p.sku].url, price: quotes[p.sku].price, at: quotes[p.sku].at }
      : p,
  )
  const devices = useMemo(
    () =>
      isHome
        ? emptyEvents
        : customDevices(project).map((d) => {
            const actual = isMap && readings.find((x) => x.id === d.id)
            return actual
              ? { ...actual, x: d.x, z: d.z, room: d.room, name: d.name }
              : { ...d, value: preview[d.id] ?? d.value }
          }),
    [project, readings, preview, isHome],
  )
  const msg = (s: string) => {
    clearTimeout(timer.current)
    note(s)
    timer.current = window.setTimeout(() => note(''), 4200)
  }
  useEffect(() => {
    document.documentElement.classList.toggle('dark', night)
    persist('dark', night)
  }, [night])
  useEffect(() => {
    if (!isMap) return
    let stop = false
    fetch('/api/space')
      .then((r) => r.json())
      .then((space) => {
        if (stop) return
        if (space) {
          const plan = fromPlan(space, false)
          plan.items = space.items
          plan.original = space.original
          plan.structure = space.structure
          setProject(plan)
          choose('')
          view(0)
        } else location.replace('/?lab')
        ready(true)
      })
      .catch(() => msg('空间服务未连接'))
    const stream = new EventSource('/api/studio/events')
    stream.onmessage = (e) => setReadings(JSON.parse(e.data).devices)
    return () => {
      stop = true
      stream.close()
    }
  }, [])
  function saveAll(all: Library) {
    try {
      const merged = { ...all }
      for (const e of Object.values(read<Library>('library', {}))) {
        if (!merged[e.id] || (merged[e.id] === saved[e.id] && e.updated > merged[e.id].updated))
          merged[e.id] = e
      }
      persist('library', merged)
      store(merged)
      setError(false)
      return true
    } catch {
      setError(true)
      msg('存储空间不足，未能保存。请导出设计 JSON。')
      return false
    }
  }
  useEffect(() => {
    if (isHome || isMap || !active || active.plan === project) return
    saveAll({ ...saved, [active.id]: { ...active, plan: project, updated: Date.now() } })
  }, [project, stage, activeId])
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy && modal !== 'capture') {
        open('')
        return
      }
      if (
        !active ||
        modal ||
        busy ||
        isHome ||
        isMap ||
        (e.target as HTMLElement)?.closest('input,textarea,select')
      )
        return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        document.querySelector<HTMLButtonElement>(e.shiftKey ? '[title="重做"]' : '[title="撤销"]')?.click()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  function change(p: Design) {
    undoList((h) => [...h.slice(-29), project])
    redoList([])
    setProject(p)
  }
  function resume(e: Entry) {
    setActive(e.id)
    setBare(false)
    activate(e.plan, e.stage)
  }
  function replace(p: Design, s: 'buy' | 'live', imported = false) {
    if (!imported && nameDraft.trim()) p = { ...p, name: nameDraft.trim() }
    let entry = createEntry(p, s)
    entry = checkpoint(entry, '初始户型')
    if (!saveAll({ ...saved, [entry.id]: entry })) return
    resume(entry)
    guide(true)
  }
  function activate(p: Design, s: 'buy' | 'live') {
    window.scrollTo(0, 0)
    lookUp('')
    setProject(p)
    choose(p.rooms[0].name)
    pick(-1)
    undoList([])
    redoList([])
    go(s)
    panel(s === 'buy' ? 0 : 4)
    open('')
    view(1)
    setWalk(false)
    setPreview({})
  }
  function begin(s: 'buy' | 'live') {
    route(s)
    setNameDraft('')
    open('start')
  }
  function capture() {
    newKey((k) => k + 1)
    load(true)
    open('capture')
  }
  async function startSample() {
    const p = example()
    if (journey === 'buy') return replace(p, 'buy')
    const scene = furnished(p, 'oak')
    const list: Device[] = await fetch('/devices.json').then((r) => r.json())
    const body = scene.items.filter((i) => !smart.includes(i.kind))
    const found = list.map((d) => {
      const kind =
        (
          {
            climate: 'ac',
            curtain: 'curtain',
            speaker: 'tv',
            appliance: 'switch',
            water: 'switch',
          } as Record<string, string>
        )[d.kind] || (smart.includes(d.kind) ? d.kind : 'sensor')
      const p = product({ kind, name: d.name })
      if (d.kind === 'speaker') {
        p.w = 0.28
        p.h = 0.13
        p.d = 0.16
      }
      if (d.kind === 'light') {
        p.w = p.d = 0.23
      }
      return {
        ...p,
        x: scale(fromX(d.x) + 1),
        z: scale(Z(d.z) + 3.5),
        room: d.room,
        entityId: d.id,
        angle: 0,
      }
    })
    replace({ ...scene, items: [...body, ...found] }, 'live')
  }
  function setRoom(n: string) {
    choose(n || project.rooms[0].name)
    pick(-1)
  }
  function applyStyle(v: string) {
    if (!active) return
    const next = furnished(project, v)
    if (project.items.length) {
      const snapshot = checkpoint(active, '更换风格前')
      if (!saveAll({ ...saved, [active.id]: snapshot })) return
      const bound = project.items.filter((x) => x.entityId)
      next.items = [
        ...next.items.filter((x) => !bound.some((b) => b.kind === x.kind && b.room === x.room)),
        ...bound,
      ]
    }
    change(next)
    msg('已应用' + (v === 'oak' ? '自然原木' : '暖调胡桃木') + '，可以撤销。')
  }
  function setIndex(i: number) {
    pick(i)
    choose(project.items[i].room)
    panel(2)
  }
  function patch(i: number, delta: Partial<Piece>) {
    const next = { ...project.items[i], ...delta }
    if (delta.kind && delta.kind !== project.items[i].kind) next.entityId = undefined
    if (delta.kind || delta.name || delta.w || delta.h || delta.d) {
      next.source = undefined
      next.at = undefined
    }
    if (
      delta.entityId &&
      (!/^[a-z_]+\.[a-z0-9_]+$/.test(delta.entityId) ||
        project.items.some((p, j) => i !== j && p.entityId === delta.entityId))
    )
      return msg('实体编号无效或已被使用')
    const r = project.rooms.find((r) => r.name === next.room)!
    if (!fits(next, r) && ('x' in delta || 'z' in delta || 'angle' in delta)) {
      msg('家具超出房间范围，已保留原位置')
      return
    }
    change({ ...project, items: project.items.map((o, j) => (j === i ? next : o)) })
  }
  function move(i: number, x: number, z: number) {
    const target = project.rooms.find((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d)
    if (!target) return msg('请把物品放在房间内')
    const [w, d] = extent(project.items[i])
    if (w > target.w || d > target.d) return msg('目标区域放不下这件家具')
    if (snap) {
      const magnet = (n: number, a: number, b: number) =>
        Math.abs(n - a) < 0.16 ? a : Math.abs(n - b) < 0.16 ? b : Math.round(n * 20) / 20
      x = magnet(x, target.x + w / 2 + 0.085, target.x + target.w - w / 2 - 0.085)
      z = magnet(z, target.z + d / 2 + 0.085, target.z + target.d - d / 2 - 0.085)
    }
    patch(i, {
      x: scale(Math.max(target.x + w / 2, Math.min(target.x + target.w - w / 2, x))),
      z: scale(Math.max(target.z + d / 2, Math.min(target.z + target.d - d / 2, z))),
      room: target.name,
    })
    choose(target.name)
  }
  function add(p: Product) {
    const r = current,
      base = { ...p, room: r.name, x: r.x + r.w / 2, z: r.z + r.d / 2, angle: 0 }
    const obj =
      lookForSpace(base, r, project.items) || lookForSpace({ ...base, angle: 90 }, r, project.items)
    if (!obj) return msg('没有足够空位，请换房间或移动现有家具。')
    change({ ...project, items: [...project.items, obj] })
    pick(project.items.length)
    panel(2)
    open('')
  }
  function finish(id: string, scope = false) {
    const key = wood.includes(id) ? 'floor' : 'paint'
    const next = { ...project.finishes }
    for (const r of project.rooms)
      if (scope || r.name === current.name) next[r.name] = { ...next[r.name], [key]: id }
    change({ ...project, finishes: next })
  }
  function adjust(r: typeof current, delta: Partial<typeof current>) {
    try {
      change(resizeRoom(project, r, delta))
    } catch (e) {
      msg((e as Error).message)
    }
  }
  async function task(name: string, job: () => Promise<void>) {
    if (busy) return
    wait(name)
    try {
      await job()
    } catch (e) {
      msg((e as Error).message)
    } finally {
      wait('')
    }
  }
  async function refresh() {
    const { quotes, missed } = await post('prices', {})
    const entries = Object.fromEntries(quotes.map((q: { sku: string }) => [q.sku, q]))
    const next = { ...read('quotes', {}), ...entries }
    setQuotes(next)
    persist('quotes', next)
    change({
      ...project,
      items: project.items.map((p) =>
        p.source && entries[p.sku] ? { ...p, price: entries[p.sku].price, at: entries[p.sku].at } : p,
      ),
    })
    msg(
      '已核验 ' +
        quotes.length +
        ' 款宜家商品' +
        (missed ? '，' + missed + ' 款保留历史价' : '，已更新预算'),
    )
  }
  async function propose() {
    const response = await post('workflow/design', {
      text: JSON.stringify({
        room: current.name,
        w: current.w,
        d: current.d,
        style,
        products: library.slice(0, 48).map(({ sku, name, w, d }) => ({ sku, name, w, d })),
      }),
    })
    const items = project.items.filter((i) => i.room !== current.name || i.entityId)
    let count = 0
    for (const v of response.placements.slice(0, 12)) {
      const p = library.find((g) => g.sku === v.sku)
      if (!p || !Number.isFinite(v.x) || !Number.isFinite(v.z)) continue
      const part = {
        ...p,
        x: scale(current.x + v.x),
        z: scale(current.z + v.z),
        room: current.name,
        angle: [90, 180, 270].includes(v.angle) ? v.angle : 0,
      }
      if (fits(part, current) && !clash(part, items)) {
        items.push(part)
        count++
      }
    }
    if (!count) throw Error('未找到合适的摆放位置，请试试更少的家具。')
    change({ ...project, items })
    open('')
    pick(-1)
    msg('已放置 ' + count + ' 件家具，可撤销。' + String(response.summary || '').slice(0, 100))
  }
  function saveDesign() {
    saveFile(
      project.name + '.json',
      JSON.stringify({ format: 'qijing-design-1', stage, plan: project }, null, 2),
    )
  }
  async function publish() {
    await post('space', project)
    open('done')
  }
  const atHome = () => {
    if (isMap) {
      location.assign('/')
      return
    }
    if (saveError && !confirm('当前修改尚未保存。确认离开？')) return
    setActive('')
    setBare(false)
    window.scrollTo(0, 0)
    go('home')
    open('')
    pick(-1)
    choose('')
    view(1)
    setWalk(false)
    time('日间')
  }
  const swap = (mode: Mode) => {
    view(mode)
    setWalk(false)
  }
  const catalogPanel = (
    <>
      <div className="ed-row">
        <h3>家具库</h3>
        <button
          className="txt"
          onClick={() => {
            type('')
            file('')
            annotate('')
            edit(undefined)
            open('product')
          }}
        >
          <Sparkles />
          录入商品
        </button>
      </div>
      <div className="seg">
        {['家具软装', '智能设备', '我的商品'].map((n, i) => (
          <button key={n} className={category === i ? 'sel' : ''} onClick={() => categoryTo(i)}>
            {n}
          </button>
        ))}
      </div>
      <input
        className="product-search"
        aria-label="搜索家具"
        placeholder="搜索商品名称或品类"
        value={searchTerm}
        onChange={(e) => lookUp(e.target.value)}
      />
      <div className="ed-grid">
        {library
          .filter((p) =>
            (p.name + (types[p.kind] || '')).toLowerCase().includes(searchTerm.trim().toLowerCase()),
          )
          .filter((p) =>
            category === 2
              ? p.sku.startsWith('user-')
              : category === 1
                ? smart.includes(p.kind)
                : !smart.includes(p.kind),
          )
          .map((p) => {
            return (
              <button key={p.sku} onClick={() => add(p)}>
                <Preview item={p} />
                <b>{p.name}</b>
                <small>{p.price === null ? '待报价' : money(p.price)}　＋</small>
              </button>
            )
          })}
      </div>
      {category === 2 && !shelf.length && <p>添加商品描述或截图，让 Astra 提取尺寸与价格。</p>}
    </>
  )
  if (!mounted) return <div className="studio">{notice || '正在获取家庭空间…'}</div>
  return (
    <div className={'studio designer ' + (isHome ? 'start-screen' : 'editing')}>
      <header className="mast">
        <button className="brand" onClick={atHome} title="返回项目首页">
          <img src="/logo.svg" alt="" />
          栖境 <strong>Studio</strong>
        </button>
        <div className="modes">
          {routes.map(([n, I], i) => (
            <button key={i} onClick={() => swap(i as Mode)} className={mode === i ? 'active' : ''}>
              <I />
              {n}
            </button>
          ))}
        </div>
        <div className="headerBtns">
          {isHome && (
            <button className="project-access" title="我的项目" onClick={() => open('library')}>
              <FolderOpen />
              我的项目
            </button>
          )}
          {!isHome && !isMap && (
            <>
              <button className="project-access" onClick={() => open('versions')} title="管理方案">
                <Layers3 />
                方案与版本
              </button>
              <button
                className="mini"
                title="撤销"
                disabled={!history.length}
                onClick={() => {
                  const prev = history.at(-1)!
                  setProject(prev)
                  if (!prev.rooms.some((r) => r.name === room)) choose(prev.rooms[0].name)
                  undoList(history.slice(0, -1))
                  redoList([project, ...future])
                  pick(-1)
                }}
              >
                <Undo2 />
              </button>
              <button
                className="mini"
                title="重做"
                disabled={!future.length}
                onClick={() => {
                  setProject(future[0])
                  if (!future[0].rooms.some((r) => r.name === room)) choose(future[0].rooms[0].name)
                  redoList(future.slice(1))
                  undoList([...history, project])
                  pick(-1)
                }}
              >
                <Redo2 />
              </button>
            </>
          )}
          <button className="mini" title={night ? '切换浅色' : '切换深色'} onClick={() => theme(!night)}>
            {night ? <Sun /> : <Moon />}
          </button>
          {isHome ? (
            <a className="lablink" href="/?lab">
              <Radio />
              家庭实验室
              <ArrowUpRight />
            </a>
          ) : (
            !isMap && (
              <button className="solid" onClick={() => open('export')}>
                <Download />
                交付方案
              </button>
            )
          )}
        </div>
      </header>
      <div className="workspace">
        <main className="viewport">
          <div className="home-title">
            {isHome && !walk && (
              <div className="before-after">
                <button className={!bare ? 'selected' : ''} onClick={() => setBare(false)}>
                  精装
                </button>
                <button className={bare ? 'selected' : ''} onClick={() => setBare(true)}>
                  毛坯
                </button>
              </div>
            )}
            {!isHome && (
              <button onClick={atHome}>
                <ArrowLeft />
                项目首页
              </button>
            )}
            <h1>{isHome ? '光谷之家' : project.name}</h1>
            <span>
              {isHome
                ? '示例户型 · 三室两厅两卫'
                : isMap
                  ? '小栖 · 家庭空间'
                  : (active?.title || '我的方案') + (saveError ? ' · 保存失败' : ' · 已自动保存')}
            </span>
          </div>
          <Viewer
            drafting={!isHome && !isMap && tab === 0}
            side={focusSide}
            resize={(delta) => adjust(current, delta)}
            layout={layout}
            mode={mode}
            startInside={walk}
            onWalk={setWalk}
            lighting={light}
            devices={devices}
            sceneName={null}
            room={isHome ? '' : room}
            selected=""
            choose={(n) => {
              if (!isHome) setRoom(n)
            }}
            onSelect={(d) => {
              choose(d.room)
              panel(4)
              pick(-1)
              setTimeout(
                () => document.getElementById('bind-' + d.id)?.scrollIntoView({ block: 'nearest' }),
                50,
              )
            }}
            edit={isHome || isMap ? undefined : { index: idx, select: setIndex, move }}
          />
          <div className="scene-bar sunbar">
            {(
              [
                ['日间', Sun],
                ['黄昏', Sunset],
                ['夜晚', Moon],
              ] as const
            ).map(([n, I]) => (
              <button key={n} className={n === light ? 'live' : ''} onClick={() => time(n)}>
                <I />
                {n}
              </button>
            ))}
            <i />
            <button
              onClick={() => {
                view(2)
                setWalk(!walk)
              }}
            >
              <Eye />
              {walk ? '返回全景' : '入户体验'}
            </button>
          </div>
        </main>
        <aside className="inspector ed-side">
          {isHome ? (
            <Welcome library={saved} begin={begin} resume={resume} open={open} />
          ) : (
            <>
              {!isMap && (
                <div className="ed-tabs">
                  {modes.map(([n, I], i) => (
                    <button
                      className={tab === i ? 'sel' : ''}
                      key={i}
                      onClick={() => {
                        panel(i)
                        pick(-1)
                      }}
                    >
                      <I />
                      {n}
                    </button>
                  ))}
                </div>
              )}
              <div className="ed-scroll" key={String(tab) + String(idx)}>
                {!isMap && guidance && (
                  <div className="coach">
                    <button title="关闭引导" onClick={() => guide(false)}>
                      <X />
                    </button>
                    <b>
                      {walk
                        ? '在室内走一走'
                        : tab === 0
                          ? '先核对户型'
                          : tab === 1
                            ? '试试不同的材质'
                            : tab === 2
                              ? '按实际尺寸摆放家具'
                              : tab === 3
                                ? '核对施工范围与单价'
                                : '核对设备位置'}
                    </b>
                    <span>
                      {walk
                        ? '拖动转头，方向键移动。切换房间可快速定位。'
                        : [
                            '点选房间修改尺寸或门窗。也可以直接应用下方的全屋风格。',
                            '点选材料只改当前房间，点击「全屋」应用到整套房。',
                            '点击家具放入房间，拖动定位。用侧栏修改颜色、尺寸和价格。',
                            '未报价的物品不计入合计。保留当前版本后可以比较另一套设计。',
                            '核对房间与实体 ID 后，将空间发布给测试版小栖。',
                          ][tab]}
                    </span>
                    {!walk && (
                      <button
                        onClick={() => {
                          if (tab === 3) {
                            open('versions')
                            return
                          }
                          if (tab === 4) {
                            open('export')
                            return
                          }
                          panel(tab + 1)
                          pick(-1)
                        }}
                      >
                        {['选择硬装', '摆放家具', '查看预算', '保存与比较', '交付空间'][tab]}
                        <ArrowRight />
                      </button>
                    )}
                  </div>
                )}
                <div className="ed-room">
                  <select
                    value={room}
                    aria-label="当前房间"
                    onChange={(e) => {
                      choose(e.target.value)
                      pick(-1)
                    }}
                  >
                    {isMap && <option value="">全部房间</option>}
                    {project.rooms.map((r) => (
                      <option key={r.name}>{r.name}</option>
                    ))}
                  </select>
                  <small>
                    {room ? (current.w * current.d).toFixed(1) + ' m²' : devices.length + ' 个点位'}
                  </small>
                </div>
                {!isMap && tab === 0 && (
                  <>
                    <div className="ed-row">
                      <h3>空间布局</h3>
                      <button className="txt" onClick={() => swap(mode === 0 ? 1 : 0)}>
                        {mode === 0 ? '查看轴测' : '平面拖拽'}
                        <ArrowRight />
                      </button>
                    </div>
                    <p>
                      {mode === 0
                        ? '拖动房间四边的绿色手柄调整尺寸，每格 5 厘米。'
                        : '尺寸单位为米。点选房间后可精确调整，或切到平面拖动墙边。'}
                    </p>
                    <div className="ed-pair">
                      {(['w', 'd', 'x', 'z'] as const).map((k, i) => (
                        <Numeric
                          key={k + current.name}
                          name={['面宽', '进深', '距左边界', '距上边界'][i]}
                          value={scale(current[k])}
                          min={i < 2 ? 0.2 : 0}
                          max={200}
                          change={(v) => adjust(current, { [k]: v })}
                        />
                      ))}
                    </div>
                    <button className="ed-border" onClick={() => open('split')}>
                      <Grid2X2 />
                      划分房间
                    </button>
                    <details
                      key={current.name}
                      className="scope"
                      onToggle={(e) => {
                        mark(e.currentTarget.open ? '北' : undefined)
                        if (e.currentTarget.open) swap(0)
                      }}
                    >
                      <summary>调整墙体与门窗</summary>
                      <StructurePanel
                        key={current.name}
                        r={current}
                        p={project}
                        change={change}
                        msg={msg}
                        mark={mark}
                      />
                    </details>
                    <h3>全屋风格</h3>
                    <p>挑一种风格快速布置全屋。替换前自动保留旧版本和已绑定的设备。</p>
                    {(['oak', 'walnut'] as const).map((v, i) => (
                      <button className="stylecard" key={v} onClick={() => applyStyle(v)}>
                        <span
                          style={{
                            background: i
                              ? 'linear-gradient(125deg,#795139 33%,#c98a68 33% 66%,#e4cbb0 66%)'
                              : 'linear-gradient(125deg,#e9d9bb 33%,#a6b6a2 33% 66%,#f6f1e8 66%)',
                          }}
                        />
                        {i ? '暖调胡桃木' : '自然原木'}
                        <ArrowRight />
                      </button>
                    ))}
                    <a className="ed-ref" href={refPage} target="_blank" rel="noreferrer">
                      灵感参考 · 宜家自然风客厅 <ArrowUpRight />
                    </a>
                    <button className="ed-border" onClick={() => open('propose')}>
                      <Sparkles />
                      Astra 设计这个房间
                    </button>
                    <button
                      className="txt"
                      onClick={() => {
                        if (confirm('清除全部陈设、绑定与饰面，保留墙体与门窗？'))
                          change({
                            ...fromPlan(project, true),
                            budget: project.budget,
                            rates: project.rates,
                            original: project.original,
                          })
                      }}
                    >
                      恢复毛坯
                    </button>
                  </>
                )}
                {!isMap && tab === 1 && (
                  <>
                    {[wood, paint].map((ids, i) => (
                      <section key={i}>
                        <h3>{i ? '墙面涂装' : '地面材料'}</h3>
                        {ids.map((id) => (
                          <div key={id} className="finish">
                            <button
                              className={
                                project.finishes[current.name]?.[i ? 'paint' : 'floor'] === id ? 'sel' : ''
                              }
                              onClick={() => finish(id)}
                            >
                              <span style={{ background: finishes[id][1] }} />
                              <div>
                                <b>{finishes[id][0]}</b>
                                <small>暂估 {money(project.rates[id] ?? finishes[id][2])} / m²</small>
                              </div>
                            </button>
                            <button className="txt" onClick={() => finish(id, true)}>
                              全屋
                            </button>
                          </div>
                        ))}
                      </section>
                    ))}
                    <p>表面工程量按房间估算，可在预算页改价。共用墙面、开放区域请按实际情况复核。</p>
                  </>
                )}
                {!isMap &&
                  tab === 2 &&
                  (item ? (
                    <>
                      <button className="txt" onClick={() => pick(-1)}>
                        <ArrowLeft />
                        返回家具库
                      </button>
                      <h3>{item.name}</h3>
                      <p>拖动物品或填写中心坐标。开启吸附后，拖动会对齐墙边或 5 厘米网格。</p>
                      <button
                        className="snap-toggle"
                        role="switch"
                        aria-checked={snap}
                        onClick={() => setSnap(!snap)}
                      >
                        <Move />
                        拖动吸附 · {snap ? '已开' : '已关'}
                      </button>
                      {(!fits(item, current) || clash(item, project.items)) && (
                        <p className="warn">占地范围与其他物品重叠或越过边界，请调整。</p>
                      )}
                      <ProductFields item={item} set={(v) => patch(idx, v)} />
                      <div className="ed-pair">
                        <Numeric
                          name="位置 X（米）"
                          value={scale(item.x - current.x)}
                          change={(x) => patch(idx, { x: x + current.x })}
                        />
                        <Numeric
                          name="位置 Z（米）"
                          value={scale(item.z - current.z)}
                          change={(z) => patch(idx, { z: z + current.z })}
                        />
                      </div>
                      <div className="ed-pair">
                        <button
                          className="ed-border"
                          onClick={() => patch(idx, { angle: (item.angle + 90) % 360 })}
                        >
                          <RotateCw />
                          {item.angle}° 旋转
                        </button>
                        <button
                          className="ed-border"
                          onClick={() => {
                            change({ ...project, items: project.items.filter((_, i) => i !== idx) })
                            pick(-1)
                          }}
                        >
                          <Trash2 />
                          移除
                        </button>
                      </div>
                      <button
                        className="ed-border"
                        onClick={() =>
                          task('生成 STEP', async () => {
                            const r = await fetch('/api/cad', {
                              method: 'POST',
                              headers: { 'content-type': 'application/json' },
                              body: JSON.stringify(item),
                            })
                            if (!r.ok) throw Error('尺寸超出 CAD 范围或生成失败')
                            saveFile(item.name + '.step', await r.blob())
                          })
                        }
                      >
                        <Download />
                        Sculta 导出简化 STEP
                      </button>
                      <p>用于比对外形尺寸，桌柜包含简化结构，其余为占位体。</p>
                    </>
                  ) : (
                    catalogPanel
                  ))}
                {!isMap && tab === 3 && (
                  <>
                    <div className="ed-row">
                      <h3>已计价 {money(costs.total)}</h3>
                      <button className="txt" onClick={() => task('核验商家价格', refresh)}>
                        <RefreshCw />
                        更新标价
                      </button>
                    </div>
                    <p>
                      硬装 {money(costs.hard)} · 家具与设备 {money(costs.soft)} · {costs.unpriced} 件待报价
                    </p>
                    <div className="budget-strip" aria-label="预算占用">
                      <i
                        style={{
                          width:
                            Math.min(100, (100 * costs.hard) / Math.max(1, project.budget, costs.total)) +
                            '%',
                        }}
                      />
                      <i
                        style={{
                          width:
                            Math.min(100, (100 * costs.soft) / Math.max(1, project.budget, costs.total)) +
                            '%',
                        }}
                      />
                    </div>
                    <Numeric
                      name="我的装修预算（元）"
                      value={project.budget}
                      change={(budget) => change({ ...project, budget })}
                    />
                    <p className={costs.total > project.budget ? 'warn' : ''}>
                      {costs.total > project.budget ? '已超出' : '预算剩余'}{' '}
                      {money(Math.abs(project.budget - costs.total))}
                    </p>
                    <BudgetScope p={project} change={change} />
                    <h3>硬装暂估</h3>
                    {[...new Set(costs.rows.map((r) => r.key))].map((k) => (
                      <Numeric
                        key={k}
                        name={
                          finishes[k][0] +
                          ' · ' +
                          costs.rows
                            .filter((r) => r.key === k)
                            .reduce((a, r) => a + r.qty, 0)
                            .toFixed(1) +
                          ' m² · 元/m²'
                        }
                        value={project.rates[k] ?? finishes[k][2]}
                        change={(v) => change({ ...project, rates: { ...project.rates, [k]: v } })}
                      />
                    ))}
                    <Numeric
                      name="施工、运输及其他费用（元）"
                      value={project.rates.extra || 0}
                      change={(v) => change({ ...project, rates: { ...project.rates, extra: v } })}
                    />
                    <h3>商品明细</h3>
                    {project.items.map(
                      (p, i) =>
                        billable(project, p.room) && (
                          <div className="priced" key={i}>
                            <button onClick={() => setIndex(i)}>
                              {p.name}
                              <b>{p.price === null ? '待报价' : money(p.price)}</b>
                            </button>
                            <small>
                              {p.room} ·{' '}
                              {p.source ? (
                                <a href={p.source} target="_blank" rel="noreferrer">
                                  宜家公开标价 {p.at?.slice(0, 10)} ↗
                                </a>
                              ) : p.sku.startsWith('user-') ? (
                                '自行录入或待核对'
                              ) : (
                                '预设暂估'
                              )}
                            </small>
                          </div>
                        ),
                    )}
                    <p>
                      更新标价仅核验拉克茶几、毕利书架、马尔姆床架，按公开页面首个标价计，不含会员优惠。硬装单价为示例，请用当地施工报价替换。未报价物品不计入合计。
                    </p>
                    <button
                      className="ed-border"
                      onClick={() =>
                        saveFile(
                          '估价清单.json',
                          JSON.stringify(
                            {
                              ...costs,
                              extra: project.rates.extra || 0,
                              items: project.items.filter((i) => billable(project, i.room)),
                            },
                            null,
                            2,
                          ),
                        )
                      }
                    >
                      导出估价明细
                    </button>
                  </>
                )}
                {(isMap || tab === 4) && (
                  <>
                    <h3>{isMap ? '家庭控制' : '设备与房间'}</h3>
                    <p>
                      {isMap
                        ? '已绑定到实验室的点位可同步控制，未匹配的仅显示位置。'
                        : '预览不会操作真实设备。选择点位可移动或关联实体，交付后小栖可读取其房间和位置。'}
                    </p>
                    {devices
                      .filter((d) => !room || d.room === room)
                      .map((d) => {
                        const actual = readings.find((v) => v.id === d.id)
                        const i = project.items.findIndex((v, i) => (v.entityId || 'preview.' + i) === d.id)
                        const Icon = symbols[d.kind] || Radio
                        return (
                          <div className="bind" id={'bind-' + d.id} key={d.id}>
                            <div className="ed-row">
                              <button onClick={() => (isMap ? choose(d.room) : setIndex(i))}>
                                <Icon />
                                {d.name}
                              </button>
                              <button
                                disabled={isMap ? !actual || actual.readonly : d.readonly}
                                onClick={() => {
                                  const v =
                                    d.kind === 'climate'
                                      ? d.value >= 30
                                        ? 16
                                        : d.value + 1
                                      : d.value
                                        ? 0
                                        : d.max
                                  if (isMap && actual)
                                    void task('调整设备', () => post('studio', { id: d.id, value: v }))
                                  else setPreview({ ...preview, [d.id]: v })
                                }}
                              >
                                {isMap && !actual ? '未连接' : label(d)}
                              </button>
                            </div>
                            {!isMap && (
                              <input
                                placeholder="实体 ID，例如 light.living"
                                defaultValue={project.items[i]?.entityId}
                                onBlur={(e) => {
                                  const entityId = e.target.value.trim() || undefined
                                  if (entityId !== project.items[i]?.entityId) patch(i, { entityId })
                                }}
                              />
                            )}
                          </div>
                        )
                      })}
                    {!isMap && (
                      <>
                        <button
                          className="ed-border"
                          onClick={() => {
                            categoryTo(1)
                            panel(2)
                            pick(-1)
                          }}
                        >
                          <Plus />
                          添加智能设备
                        </button>
                        <button className="ed-primary" onClick={() => open('export')}>
                          <CloudUpload />
                          发布给小栖
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
              {!isMap && (
                <button className="costbar" onClick={() => panel(3)}>
                  <span>方案估价</span>
                  <b>{money(costs.total)}</b>
                  <ChevronRight />
                </button>
              )}
            </>
          )}
        </aside>
      </div>
      {loaded && (
        <div hidden={modal !== 'capture'}>
          <Suspense fallback={<div className="shade">打开录入工具…</div>}>
            <Capture
              key={journey + sourceKey}
              projectName={nameDraft}
              journey={journey}
              active={modal === 'capture'}
              onClose={() => open('')}
              onPreview={(p) => replace(fromPlan(p, journey === 'buy'), journey, true)}
            />
          </Suspense>
        </div>
      )}
      {modal && modal !== 'capture' && (
        <div
          className="shade ed-shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) open('')
          }}
        >
          <section className={'ed-modal ' + (modal === 'compare' ? 'compare-modal' : '')} role="dialog">
            <div className="ed-row">
              <h2>
                {
                  (
                    {
                      library: '我的项目',
                      versions: '方案与版本',
                      compare: '方案对比',
                      start: journey === 'buy' ? '从毛坯开始试住' : '还原已有住宅',
                      product: '录入我的商品',
                      propose: '为' + current.name + '设计布局',
                      export: '交付方案',
                      done: '已发布家庭空间',
                      guide: '从图纸到入住',
                      split: '划分' + current.name,
                      import: '打开本地方案',
                    } as Record<string, string>
                  )[modal]
                }
              </h2>
              <button className="mini" title="关闭窗口" disabled={!!busy} onClick={() => open('')}>
                <X />
              </button>
            </div>
            {['library', 'compare', 'versions'].includes(modal) && (
              <Manager
                key={modal}
                mode={modal}
                active={active}
                library={saved}
                save={saveAll}
                resume={resume}
                notice={msg}
                open={open}
                apply={(e) => {
                  setProject(e.plan)
                  open('')
                }}
              />
            )}
            {modal === 'start' && (
              <>
                <p>
                  {journey === 'buy'
                    ? '上传户型图，校准比例，识别墙体与门窗。进入毛坯后再选材料、家具和预算。'
                    : '上传户型图和全屋视频。模型会从画面中提取陈设与设备，核对后可匹配 Home Assistant 清单。'}
                </p>
                <label>
                  项目名称（可选）
                  <input
                    maxLength={36}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder={journey === 'buy' ? '例如，湖边三居' : '例如，我现在的家'}
                  />
                </label>
                <button className="ed-primary" onClick={capture}>
                  <ScanLine />
                  录入自己的户型
                </button>
                <button className="ed-border" onClick={() => task('准备样板', startSample)}>
                  {journey === 'buy' ? '体验光谷之家毛坯' : '体验已布置样板'}
                </button>
              </>
            )}
            {modal === 'guide' && (
              <>
                <p>
                  买房时，从毛坯检查动线和家具尺寸。入住后，用实拍校准设备位置。两条路径都可修改设计、导出模型和发布空间。拖动旋转，滚轮缩放。在
                  3D 漫游中选择进入室内，使用方向键移动，拖动观察。
                </p>
                <p>建模图仅供体验，估算尺寸及墙体性质需要现场复核。</p>
              </>
            )}
            {modal === 'import' && (
              <>
                <p>选择由工作台交付的设计 JSON。导入前会校验数据。</p>
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f)
                      task('读取设计', async () => {
                        const data = JSON.parse(await f.text())
                        if (data.format !== 'qijing-design-1' || !['buy', 'live'].includes(data.stage))
                          throw Error('请选择栖境设计方案 JSON')
                        const v = data.plan as Design
                        if (
                          !Array.isArray(v.rooms) ||
                          !v.rooms.length ||
                          v.rooms.length > 80 ||
                          !Array.isArray(v.items) ||
                          v.items.length > 500 ||
                          !v.finishes ||
                          !v.rates ||
                          !v.rooms.every(
                            (r) =>
                              r.name &&
                              v.finishes[r.name] &&
                              [r.x, r.z, r.w, r.d].every(Number.isFinite) &&
                              r.w > 0 &&
                              r.d > 0,
                          ) ||
                          !v.items.every(
                            (i) =>
                              v.rooms.some((r) => r.name === i.room) &&
                              [i.w, i.d, i.h, i.x, i.z, i.angle].every(Number.isFinite) &&
                              (!i.source || i.source.startsWith('https://www.ikea.cn/')),
                          )
                        )
                          throw Error('房间和家具数据不完整')
                        replace(v, data.stage, true)
                      })
                  }}
                />
              </>
            )}
            {modal === 'product' && (
              <>
                <p>
                  粘贴商品规格、报价或上传商品截图。点击分析后将发送给配置的 Astra
                  网关，请先移除订单和个人信息。
                </p>
                <textarea
                  placeholder="例如，云杉餐桌，150×80×75 cm，1999 元"
                  value={text}
                  maxLength={12000}
                  onChange={(e) => type(e.target.value)}
                />
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    file('')
                    if (!f) return
                    if (f.size > 4500000) return msg('图片请小于 4.5 MB')
                    const r = new FileReader()
                    r.onload = () => file(String(r.result))
                    r.readAsDataURL(f)
                  }}
                />
                <button
                  className="ed-primary"
                  disabled={(!text && !image) || !!busy}
                  onClick={() =>
                    task('Astra 正在提取商品', async () => {
                      const v = await post('workflow/product', { text, image })
                      edit(product(v))
                      annotate(String(v.notes || ''))
                    })
                  }
                >
                  <Sparkles />用 GPT-6.3 Astra 分析
                </button>
                {!draft ? (
                  <button className="ed-border" onClick={() => edit(product({ kind: 'table' }))}>
                    手动录入
                  </button>
                ) : (
                  <>
                    <p>{notes} 请核对尺寸和价格。</p>
                    <ProductFields item={draft} set={(v) => edit({ ...draft, ...v })} />
                    <button
                      className="ed-primary"
                      disabled={!draft.name.trim()}
                      onClick={() => {
                        const next = [draft, ...shelf]
                        setShelf(next)
                        persist('shelf', next)
                        categoryTo(2)
                        open('')
                        msg('已加入我的商品，点击即可放入当前房间')
                      }}
                    >
                      确认加入家具库
                    </button>
                  </>
                )}
              </>
            )}
            {modal === 'propose' && (
              <>
                <p>
                  仅发送当前房间名称、尺寸、需求和商品清单。替换本房间未绑定的物品，自动过滤越界和重叠，支持撤销。
                </p>
                <textarea value={style} onChange={(e) => describe(e.target.value)} />
                <button
                  className="ed-primary"
                  disabled={!!busy}
                  onClick={() => task('Astra 正在设计', propose)}
                >
                  生成房间方案
                </button>
              </>
            )}
            {modal === 'split' && (
              <Split
                r={current}
                p={project}
                run={(name, axis, size) => {
                  if (!name.trim() || project.rooms.some((r) => r.name === name))
                    return msg('请填写不同的房间名')
                  const start = axis === 'w' ? 'x' : 'z'
                  if (!Number.isFinite(size) || size < 0.6 || current[axis] - size < 0.6)
                    return msg('两边至少保留 0.6 米')
                  try {
                    change(partition(project, current, name, axis, size))
                  } catch (e) {
                    return msg((e as Error).message)
                  }
                  choose(name)
                  open('')
                }}
              />
            )}
            {modal === 'export' && (
              <>
                <p>
                  保存设计文件可在其他设备继续编辑。要导出三维模型，请使用视图右上角的「图层 → 导出 GLB」。
                </p>
                <button className="ed-border" onClick={saveDesign}>
                  <Download />
                  导出设计 JSON
                </button>
                <p>
                  发布将替换测试版小栖的空间，只包含房间、家具和点位，不含原图、视频或报价。只有匹配样板实体的点位才可控制仿真设备。
                </p>
                <button className="ed-primary" onClick={() => task('发布空间', publish)}>
                  <CloudUpload />
                  确认发布给测试版小栖
                </button>
                <button
                  className="txt"
                  onClick={() =>
                    task('撤回空间', async () => {
                      const r = await fetch('/api/space', {
                        method: 'DELETE',
                        headers: { 'X-Studio-Confirm': 'remove' },
                      })
                      if (!r.ok) throw Error('撤回失败')
                      open('')
                      msg('已撤回空间')
                    })
                  }
                >
                  撤回已发布的空间
                </button>
              </>
            )}
            {modal === 'done' && (
              <>
                <p>空间快照已写入本机，可在测试版小栖的三维空间里查看。</p>
                <a href="/?map" target="_blank" className="ed-primary">
                  打开设备地图 <ArrowUpRight />
                </a>
              </>
            )}
          </section>
        </div>
      )}
      {(busy || notice) && (
        <div className="ed-toast" role="status">
          {busy || notice}
        </div>
      )}
    </div>
  )
}
function Split({
  r,
  p,
  run,
}: {
  r: CustomPlan['rooms'][number]
  p: Design
  run: (s: string, k: 'w' | 'd', v: number) => void
}) {
  const initial = useMemo(() => suggestPartition(p, r), [p, r])
  const [name, set] = useState(''),
    [axis, side] = useState<'w' | 'd'>(initial.axis),
    [n, value] = useState(String(initial.size))
  const issue = (() => {
    try {
      if (!Number.isFinite(+n) || +n < 0.6 || r[axis] - Number(n) < 0.6) return '两个房间各需至少 0.6 米。'
      partition(p, r, '临时区域', axis, +n)
      return ''
    } catch (e) {
      return (e as Error).message
    }
  })()
  return (
    <>
      <p>新增一段带门隔墙。仅供空间推演，承重与施工条件需另行核验。</p>
      <label>
        新房间名称
        <input value={name} onChange={(e) => set(e.target.value)} maxLength={30} />
      </label>
      <label>
        分隔方向
        <select
          value={axis}
          onChange={(e) => {
            const a = e.target.value as 'w' | 'd'
            side(a)
            value(String(suggestPartition(p, r, a).size))
          }}
        >
          <option value="w">左右分隔</option>
          <option value="d">前后分隔</option>
        </select>
      </label>
      <label>
        原房间保留长度（米）
        <input type="number" step=".1" value={n} onChange={(e) => value(e.target.value)} />
      </label>
      <p className={issue ? 'warn' : ''}>
        {issue || '分隔后两侧分别为 ' + scale(+n) + ' 米和 ' + scale(r[axis] - Number(n)) + ' 米。'}
      </p>
      <button
        disabled={!!issue || !name.trim()}
        className="ed-primary"
        onClick={() => run(name.trim(), axis, +n)}
      >
        确认分隔
      </button>
    </>
  )
}
