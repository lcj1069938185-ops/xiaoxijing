import { spaceKey } from './projects'
import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  Box,
  Boxes,
  Plus,
  ScanLine,
  ChevronDown,
  Search,
  X,
  ChevronRight,
  House,
  LogOut,
  Clapperboard,
  Moon,
  Sunrise,
  Wind,
  Droplets,
  Thermometer,
  Flame,
  RotateCcw,
  Check,
  ArrowUpRight,
  ArrowLeft,
  CircleAlert,
  Waves,
  MonitorCog,
  MapPin,
  Radio,
  PlugZap,
  type LucideIcon,
} from 'lucide-react'
import { Viewer } from './Viewer'
import { type Device, type Mode, type Studio, sample, customLayout, customDevices } from './plan'
import { groups, label, symbols } from './devices'
import type { CustomPlan } from './Capture'
import './studio.css'
import { Designer } from './Designer'
const Capture = lazy(() => import('./Capture'))
const modes: [string, LucideIcon][] = [
  ['2D 平面', LayoutDashboard],
  ['2.5D 轴测', Boxes],
  ['3D 漫游', Box],
]
const scenes: Record<string, LucideIcon> = {
  home: House,
  away: LogOut,
  movie: Clapperboard,
  sleep: Moon,
  morning: Sunrise,
}
const events: [string, string, string, LucideIcon, string][] = [
  ['air', '书房空气变差', 'PM2.5 升至 86 μg/m³，关闭净化器', Wind, 'sensor.study_pm25'],
  ['cold', '客厅突然降温', '室温降至 16°C，关闭空调', Thermometer, 'sensor.living_temp'],
  ['sun', '清晨强光入室', '主卧睡眠中，照度 1250 lx，窗帘打开', Sunrise, 'sensor.master_lux'],
  ['smoke', '厨房烟雾报警', '触发厨房烟雾探测器', Flame, 'binary_sensor.kitchen_smoke'],
  ['leak', '水槽下方漏水', '触发厨房水浸探测器', Waves, 'binary_sensor.kitchen_leak'],
  ['normal', '恢复传感器', '恢复默认读数，保留设备当前状态', RotateCcw, ''],
]
const priorities = [
  'light.living',
  'switch.living_ac',
  'cover.living',
  'media_player.living_tv',
  'fan.study',
  'vacuum.living',
  'light.dining',
  'lock.entry',
  'camera.entry',
]
const sortIndex = (id: string) => (priorities.includes(id) ? priorities.indexOf(id) : 999)
function Scale({ d, change }: { d: Device; change: (n: number) => void }) {
  const [value, set] = useState(d.value)
  useEffect(() => set(d.value), [d.value])
  return (
    <div className="range">
      <div>
        {d.readonly
          ? '模拟读数'
          : d.kind === 'light'
            ? '灯光亮度'
            : d.kind === 'curtain'
              ? '开合程度'
              : d.kind === 'climate'
                ? '目标温度'
                : '运行强度'}
        <b>
          {value}
          {d.unit}
        </b>
      </div>
      <input
        aria-label={d.name + '数值'}
        type="range"
        min={d.min}
        max={d.max}
        step={d.step}
        value={value}
        onChange={(e) => set(+e.target.value)}
        onPointerUp={(e) => change(+e.currentTarget.value)}
        onKeyUp={(e) => change(+e.currentTarget.value)}
        onBlur={() => {
          if (value !== d.value) change(value)
        }}
      />
    </div>
  )
}
function App() {
  const [base, setBase] = useState<Studio>({ devices: [], scenes: [], activeScene: null })
  const [custom, preview] = useState<CustomPlan | null>(null)
  const [mine, setMine] = useState<Device[]>([])
  const [mode, setMode] = useState<Mode>(1)
  const [connected, online] = useState(false)
  const [room, setRoom] = useState('')
  const [roomMenu, toggleRoom] = useState(false)
  const [tab, go] = useState(0)
  const [selected, select] = useState('')
  const [group, filter] = useState('全部')
  const [q, search] = useState('')
  const [overlay, open] = useState('')
  const [recorded, setRecorded] = useState(false)
  const [notice, tell] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const layout = useMemo(() => (custom ? customLayout(custom) : sample), [custom])
  const devices = custom ? mine : base.devices
  const areas = [...new Set(custom ? custom.rooms.map((r) => r.name) : devices.map((d) => d.room))]
  const notify = (s: string) => {
    tell(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => tell(''), 3200)
  }
  useEffect(() => {
    const stream = new EventSource('/api/studio/events')
    stream.onmessage = (e) => {
      setBase(JSON.parse(e.data))
      online(true)
    }
    stream.onerror = () => online(false)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        open('')
        toggleRoom(false)
        select('')
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      stream.close()
      document.removeEventListener('keydown', key)
    }
  }, [])
  async function send(data: object, message?: string) {
    try {
      const r = await fetch('/api/studio', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
      })
      const result = await r.json()
      if (!r.ok) throw Error(result.error)
      setBase(result)
      if (message) notify(message)
    } catch (e) {
      notify((e as Error).message || '操作失败')
    }
  }
  function change(d: Device, value: number) {
    if (custom) {
      setMine(mine.map((v) => (v.id === d.id ? { ...v, value } : v)))
      return
    }
    if (value !== d.value) void send({ id: d.id, value, simulate: d.readonly })
  }
  function choose(name: string) {
    setRoom(name)
    toggleRoom(false)
    search('')
    filter('全部')
    go(0)
    select('')
    list.current?.scrollTo(0, 0)
  }
  function pinpoint(d: Device) {
    choose(d.room)
    select(d.id)
    setTimeout(() => {
      document.getElementById(d.id)?.scrollIntoView({ block: 'nearest' })
    }, 50)
  }
  function showPlan(p: CustomPlan | null) {
    setMine(p ? customDevices(p) : [])
    preview(p)
    choose('')
    setMode(1)
    open('')
  }
  const filtered = devices
    .filter(
      (d) =>
        (!room || room === d.room) &&
        (group === '全部' || groups[group].includes(d.kind)) &&
        [d.name, d.room, d.id].join(' ').toLowerCase().includes(q.toLowerCase().trim()),
    )
    .sort((a, b) => sortIndex(a.id) - sortIndex(b.id))
  const get = (id: string) => devices.find((v) => v.id === id)
  const hazard = devices.find((d) => d.value && ['gas', 'smoke', 'leak'].includes(d.kind))
  const stats: [string, string, LucideIcon][] = [
    ['室内温度', 'sensor.living_temp', Thermometer],
    ['相对湿度', 'sensor.living_humidity', Droplets],
    ['PM2.5', 'sensor.study_pm25', Wind],
  ]
  const name = custom?.name || '光谷之家'
  return (
    <div
      className="studio"
      onClick={() => {
        if (roomMenu) toggleRoom(false)
      }}
    >
      <header className="mast">
        <div className="brand">
          <img src="/logo.svg" alt="" />
          <a href="/" style={{ textDecoration: 'none', color: 'inherit' }}>
            栖境
          </a>
          <span />
          家庭实验室
        </div>
        <div className="modes">
          {modes.map(([n, I], i) => (
            <button
              key={n}
              aria-pressed={mode === i}
              className={mode === i ? 'active' : ''}
              onClick={() => setMode(i as Mode)}
            >
              <I />
              {n}
            </button>
          ))}
        </div>
        <div className="headerBtns">
          {custom ? (
            <button className="outline" onClick={() => showPlan(null)}>
              <ArrowLeft />
              样板家庭
            </button>
          ) : (
            <button className="outline" onClick={() => open('plan')}>
              <ScanLine />
              户型原图
            </button>
          )}
          <button
            className="solid"
            onClick={() => {
              setRecorded(true)
              open('capture')
            }}
          >
            <Plus />
            {custom ? '编辑户型' : '录入新家'}
          </button>
        </div>
      </header>
      <div className="workspace">
        <main className="viewport">
          <div className="home-title">
            <h1>{name}</h1>
            <span>
              {custom ? '我的户型预览' : '三室两厅两卫'}
              <i />
              {areas.length} 个区域
            </span>
          </div>
          <Viewer
            layout={layout}
            sceneName={custom ? null : base.activeScene}
            mode={mode}
            devices={devices}
            room={room}
            selected={selected}
            choose={choose}
            onSelect={pinpoint}
          />
          {hazard && (
            <button className="alarm-bar" onClick={() => pinpoint(hazard)}>
              <CircleAlert />
              {hazard.room} · {hazard.name}已触发 <ChevronRight />
            </button>
          )}
          {!custom ? (
            <div className="scene-bar">
              <span>快捷场景</span>
              {base.scenes.map((s) => {
                const Icon = scenes[s.id] || House
                return (
                  <button
                    key={s.id}
                    className={base.activeScene === s.id ? 'live' : ''}
                    onClick={() => send({ scene: s.id }, '已切换到' + s.name + '场景')}
                  >
                    <Icon />
                    {s.name}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="scene-bar custom-bar">本地预览 · 设备状态仅在此预览有效</div>
          )}
          {notice && (
            <div className="toast" role="status">
              {notice}
            </div>
          )}
        </main>
        <aside className="inspector">
          <div className="overview">
            <div className="summary">
              <h2>{custom ? '户型概览' : '全屋概览'}</h2>
              <span className={connected ? 'online' : 'offline'}>
                <i />
                {custom ? '本地预览' : connected ? '仿真运行中' : '连接中断'}
              </span>
            </div>
            {!custom ? (
              <div className="stats">
                {stats.map(([title, id, Icon]) => {
                  const d = get(id)
                  return (
                    <button key={id} title={d?.room + ' · ' + title} onClick={() => d && pinpoint(d)}>
                      <span>
                        <Icon />
                        {title}
                      </span>
                      <strong>
                        {d?.value ?? '–'}
                        <small>{id.includes('pm25') ? 'μg/m³' : d?.unit}</small>
                      </strong>
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="dimension">
                {custom.width} × {custom.depth} m　·　{custom.items.length} 件陈设与设备
              </div>
            )}
          </div>
          <div className="tabs">
            <button className={tab === 0 ? 'chosen' : ''} onClick={() => go(0)}>
              智能设备 <span>{devices.length}</span>
            </button>
            {!custom && (
              <button className={tab === 1 ? 'chosen' : ''} onClick={() => go(1)}>
                模拟事件
              </button>
            )}
          </div>
          {tab === 0 ? (
            <>
              <div className="filters">
                <div className="find">
                  <button
                    className="room-picker"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleRoom(!roomMenu)
                    }}
                  >
                    <MapPin />
                    {room || '全部区域'}
                    <ChevronDown />
                  </button>
                  <label>
                    <Search />
                    <input
                      aria-label="搜索设备"
                      placeholder="搜索设备"
                      value={q}
                      onChange={(e) => {
                        search(e.target.value)
                        select('')
                      }}
                    />
                    {q && (
                      <button aria-label="清除搜索" onClick={() => search('')}>
                        <X />
                      </button>
                    )}
                  </label>
                  {roomMenu && (
                    <div className="room-menu">
                      {['', ...areas].map((a) => (
                        <button className={a === room ? 'selected' : ''} key={a} onClick={() => choose(a)}>
                          {a || '全部区域'}
                          {a === room && <Check />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="groups">
                  {Object.keys(groups).map((n) => (
                    <button
                      className={group === n ? 'chosen' : ''}
                      key={n}
                      onClick={() => {
                        filter(n)
                        select('')
                        list.current?.scrollTo(0, 0)
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="device-list" ref={list}>
                {filtered.map((d) => {
                  const Icon = symbols[d.kind] || Radio,
                    active = d.id === selected,
                    alarm = ['leak', 'gas', 'smoke'].includes(d.kind) && d.value
                  return (
                    <div key={d.id} id={d.id} className={'entry ' + (active ? 'expanded' : '')}>
                      <div className="device">
                        <button className="device-detail" onClick={() => select(active ? '' : d.id)}>
                          <div
                            className={
                              'glyph ' +
                              d.kind +
                              (!d.value && !d.readonly ? ' off' : '') +
                              (alarm ? ' danger' : '')
                            }
                          >
                            <Icon />
                          </div>
                          <div className="type">
                            <b>{d.name}</b>
                            <small>
                              {d.room} · {d.kind === 'light' && d.value ? '亮度 ' : ''}
                              {label(d)}
                            </small>
                          </div>
                        </button>
                        {d.readonly || d.min > 0 ? (
                          <button
                            className="to-detail"
                            title="查看详情"
                            onClick={() => select(active ? '' : d.id)}
                          >
                            <ChevronRight />
                          </button>
                        ) : (
                          <button
                            className="switch"
                            role="switch"
                            aria-checked={!!d.value}
                            aria-label={d.name}
                            onClick={() => change(d, d.value ? 0 : d.max)}
                          >
                            <i />
                          </button>
                        )}
                      </div>
                      {active && (
                        <div className="detail-panel">
                          {d.max > 1 ? (
                            <Scale d={d} change={(v) => change(d, v)} />
                          ) : d.readonly ? (
                            <button className="inject" onClick={() => change(d, d.value ? 0 : 1)}>
                              模拟{d.value ? '恢复' : '触发'}
                            </button>
                          ) : null}
                          <code>{d.id}</code>
                        </div>
                      )}
                    </div>
                  )
                })}
                {!filtered.length && (
                  <div className="empty">
                    <Search />
                    没有匹配的设备<button onClick={() => choose('')}>查看全部</button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="device-list events">
              <p>改变仿真家庭的读数和设备状态，在测试版小栖中观察管家的反应。</p>
              {events.map(([id, n, detail, Icon, target]) => (
                <button
                  key={id}
                  className="event"
                  onClick={() => {
                    setRoom('')
                    select(target)
                    send({ event: id }, n + ' · 已模拟')
                  }}
                >
                  <div className="glyph">
                    <Icon />
                  </div>
                  <div className="type">
                    <b>{n}</b>
                    <small>{detail}</small>
                  </div>
                  <ChevronRight />
                </button>
              ))}
              <button className="reset" onClick={() => open('reset')}>
                <RotateCcw />
                重置仿真家庭
              </button>
            </div>
          )}
          {!custom && (
            <a className="agent-link" href="http://127.0.0.1:5181" target="_blank" rel="noreferrer">
              <span className="avatar">
                <i />⌣<i />
              </span>
              <div>
                <b>小栖管家</b>
                <small>Home Assistant 仿真联调</small>
              </div>
              <ArrowUpRight />
            </a>
          )}
        </aside>
      </div>
      {recorded && (
        <div hidden={overlay !== 'capture'}>
          <Suspense fallback={<div className="shade">载入中…</div>}>
            <Capture active={overlay === 'capture'} onClose={() => open('')} onPreview={showPlan} />
          </Suspense>
        </div>
      )}
      {['plan', 'reset'].includes(overlay) && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open('')
          }}
        >
          <section className="dialog" role="dialog">
            <div className="dialog-head">
              <h2>{overlay === 'plan' ? '户型原图' : '重置仿真家庭？'}</h2>
              <button title="关闭" onClick={() => open('')}>
                <X />
              </button>
            </div>
            {overlay === 'plan' ? (
              <>
                <img src="/plan.png" alt="光谷之家原始户型图" />
                <p>
                  依据 12.60 m × 11.70 m
                  两条标注分别校准。外扩电梯厅、墙高、家具和点位为示意，实际以测量为准。
                </p>
              </>
            ) : (
              <>
                <p>设备值和传感器读数将恢复为默认值。测试版管家的记忆和你的户型草稿会保留。</p>
                <button
                  className="solid"
                  onClick={() => {
                    send({ reset: true }, '已重置仿真家庭')
                    choose('')
                    open('')
                  }}
                >
                  确认重置
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
if (localStorage.getItem(spaceKey + 'dark') === 'true') document.documentElement.classList.add('dark')
createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).has('lab') ? <App /> : <Designer />,
)
