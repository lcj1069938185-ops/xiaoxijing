import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  House,
  Layers3,
  BrainCircuit,
  History,
  Settings2,
  Sun,
  Clapperboard,
  Moon,
  LogOut,
  AirVent,
  Lightbulb,
  Lamp,
  Blinds,
  TvMinimal,
  Wind,
  ChevronRight,
  Thermometer,
  Droplets,
  Leaf,
  X,
  Power,
  Check,
  CalendarDays,
  Clock3,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react'
import { Assistant } from './Assistant'
import { request, status, type Device, type Data, type Profile } from './types'
import './style.css'
import './companion.css'

const tabs: [string, LucideIcon][] = [
  ['家庭总览', House],
  ['场景联动', Layers3],
  ['AI 上下文', BrainCircuit],
  ['操作记录', History],
]
const scenes: [string, string, LucideIcon, string][] = [
  ['home', '回家模式', Sun, '#ffd28c'],
  ['away', '离家模式', LogOut, '#a9ceff'],
  ['movie', '观影模式', Clapperboard, '#c1aeff'],
  ['sleep', '睡眠模式', Moon, '#a5baff'],
]
const devices: Record<string, [LucideIcon, string, string, number, number]> = {
  light: [Lightbulb, '#ffd282', '%', 1, 100],
  ac: [AirVent, '#87ccff', '°C', 16, 30],
  curtain: [Blinds, '#bcb0ff', '%', 0, 100],
  shade: [Blinds, '#bcb0ff', '%', 0, 100],
  tv: [TvMinimal, '#95befc', '', 0, 0],
  lamp: [Lamp, '#ffbb85', '%', 1, 100],
  fan: [Wind, '#79e4c2', ' 档', 1, 3],
}
const pad = (n: number) => String(n).padStart(2, '0')
function Switch({
  on,
  onClick,
  label,
  disabled,
}: {
  on: boolean
  onClick: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      role="switch"
      aria-label={label}
      aria-checked={on}
      className={'toggle ' + (on ? 'on' : '')}
      disabled={disabled}
      onClick={onClick}
    >
      <i />
    </button>
  )
}
function DeviceIcon({ d }: { d: Device }) {
  const [Icon, color] = devices[d.id]
  return (
    <div className="device-icon" style={{ color: d.on ? color : undefined }}>
      <Icon size={25} strokeWidth={1.8} />
    </div>
  )
}
function App() {
  const [dashboard, openDashboard] = useState(false)
  const [now, setNow] = useState(new Date())
  const [data, setData] = useState<Data>()
  const [tab, go] = useState(0)
  const [room, setRoom] = useState('全部')
  const [modal, setModal] = useState('')
  const [value, adjust] = useState(0)
  const [notice, setNotice] = useState('')
  const timer = useRef<number>(0)
  const [error, setError] = useState(false)
  const [pending, wait] = useState(false)
  const [draft, setDraft] = useState<Profile>()
  const notify = (text: string) => {
    setNotice(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNotice(''), 3100)
  }
  const refresh = () =>
    request('state')
      .then((s) => {
        setData(s)
        setError(false)
      })
      .catch((e) => { if (e.name !== 'AbortError') setError(true) })
  useEffect(() => {
    if (!data?.real) return
    const events = new EventSource('/api/events')
    events.onmessage = (e) => {
      setData(JSON.parse(e.data))
      setError(false)
    }
    return () => events.close()
  }, [data?.real])
  useEffect(() => {
    refresh()
    const interval = setInterval(() => {
      setNow(new Date())
      refresh()
    }, 15000)
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal('')
    }
    document.addEventListener('keydown', close)
    return () => {
      clearInterval(interval)
      document.removeEventListener('keydown', close)
    }
  }, [])
  if (!data)
    return (
      <div className="loading">
        {error ? <button onClick={refresh}>连接失败，点击重试</button> : '正在连接家庭…'}
      </div>
    )
  const { environment: env, profile, model, real, write } = data
  const rooms = ['全部', ...new Set(data.devices.map((d) => d.room))]
  const list = data.devices.filter((d) => room === '全部' || d.room === room)
  const h = now.getHours()
  const greeting =
    h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'
  const device = data.devices.find((d) => d.id === modal)
  const actions: typeof scenes = data.canPair ? [] : real
    ? data.presets.map((p) => [p.key, p.name, Layers3, '#86e8d6'])
    : scenes
  const p = draft || profile
  const change = (partial: Partial<Profile>) => setDraft({ ...p, ...partial })
  async function act(path: string, body: unknown) {
    if (pending) return
    wait(true)
    try {
      const r = await request(path, body)
      setData(r)
      if (path === 'profile') {
        setDraft(undefined)
        notify('AI 上下文已保存')
      }
      if (path === 'scene')
        notify(
          r.result.scene +
            (r.result.failed.length
              ? ' · 部分设备未完成，请查看状态'
              : r.real
                ? ' · 已发送指令'
                : ' · 已执行'),
        )
      if (path === 'device') notify(r.device.name + ' · ' + status(r.device))
      setModal('')
    } catch (e) {
      notify((e as Error).message)
      refresh()
    } finally {
      wait(false)
    }
  }
  const run = (scene: string) => act('scene', { scene })
  const toggle = (d: Device) => act('device', { id: d.id, on: !d.on })
  const selectTab = (i: number) => {
    go(i)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return (
    <>
      <Assistant
        data={data}
        update={setData}
        notify={notify}
        greeting={greeting}
        refresh={refresh}
        hidden={dashboard}
        offline={error}
        open={(i) => {
          selectTab(i)
          openDashboard(true)
        }}
      />
      {dashboard && (
        <>
          <header>
            <div className="shell flex items-center justify-between">
              <button
                className="brand flex items-center"
                title="返回小栖"
                onClick={() => openDashboard(false)}
              >
                <img src="/icon.svg" alt="" />
                返回小栖
              </button>
              <nav>
                {tabs.map(([label, Icon], i) => (
                  <button key={i} onClick={() => selectTab(i)} className={tab === i ? 'selected' : ''}>
                    <Icon size={18} />
                    {label}
                  </button>
                ))}
              </nav>
              <div className="meta flex items-center">
                <button className="connection" onClick={() => setModal('settings')}>
                  <i className={error ? 'error' : ''} />
                  {error ? '连接中断' : real ? 'Home Assistant' : '模拟家庭'}
                </button>
                <button className="icon settings" title="连接设置" onClick={() => setModal('settings')}>
                  <Settings2 />
                </button>
              </div>
            </div>
          </header>
          <main className="shell" style={{ display: 'block', maxWidth: 1120 }}>
            <section className="left">
              {tab === 0 && (
                <>
                  <section className="hero">
                    <div className="date flex items-center">
                      <CalendarDays size={16} />
                      {now.getMonth() + 1}月{now.getDate()}日　{'星期' + '日一二三四五六'[now.getDay()]}
                      <i />
                      <Clock3 size={16} />
                      {pad(h)}:{pad(now.getMinutes())}
                    </div>
                    <h1>
                      {greeting}，{profile.nickname || '欢迎回家'}
                    </h1>
                    <div className="env flex items-center">
                      {env ? (
                        <>
                          <Thermometer />
                          {env.temperature}°C
                          <i />
                          <Droplets />
                          {env.humidity}%<i />
                          <Leaf />
                          {env.air === '优' ? '空气优' : 'PM2.5 偏高'}
                        </>
                      ) : (
                        <>
                          已接入 {data.devices.length} 台设备
                          <i />
                          {data.devices.filter((d) => d.on).length} 台开启
                        </>
                      )}
                    </div>
                    <div className="quick">
                      {actions.slice(0, 4).map(([key, name, Icon, color]) => (
                        <button
                          key={key}
                          onClick={() => run(key)}
                          disabled={
                            pending ||
                            !write ||
                            (real && !data.presets.find((p) => p.key === key)?.available)
                          }
                          title={write ? name : '只读模式'}
                        >
                          <Icon style={{ color }} />
                          {name}
                        </button>
                      ))}
                    </div>
                  </section>
                  <div className="section-title flex items-center justify-between">
                    <h2>
                      我的设备<span>{data.devices.length}</span>
                    </h2>
                    <div className="filters">
                      {rooms.map((r) => (
                        <button
                          key={r}
                          className={r === room ? 'active' : ''}
                          onClick={() => setRoom(r)}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid-devices">
                    {list.map((d) => (
                      <article key={d.id} className={'tile ' + (d.on ? 'active' : '')}>
                        <button
                          className="detail"
                          onClick={() => {
                            setModal(d.id)
                            adjust(d.value ?? devices[d.id][3])
                          }}
                        >
                          <DeviceIcon d={d} />
                          <strong>{d.name}</strong>
                          <div className="summary">
                            {d.room}
                            <span>·</span>
                            {status(d)}
                            <ChevronRight size={16} />
                          </div>
                        </button>
                        <Switch
                          on={d.on}
                          onClick={() => toggle(d)}
                          label={d.name}
                          disabled={pending || !write || d.offline}
                        />
                      </article>
                    ))}
                  </div>
                </>
              )}
              {tab !== 0 && (
                <section className="subpage">
                  <h2>{tabs[tab][0]}</h2>
                  {tab === 1 && (
                    <div className="scenes">
                      {!actions.length && <p>在 HA_PRESETS 中配置要授权的 Home Assistant 预设。</p>}
                      {actions.map(([key, name, Icon, color]) => (
                        <article className="panel" key={key}>
                          <h3>
                            <Icon style={{ color }} />
                            {name}
                          </h3>
                          {real ? (
                            <p>{data.presets.find((p) => p.key === key)?.id}</p>
                          ) : (
                            Object.entries(data.scenes[key]).map(([id, v]) => {
                              const d = data.devices.find((d) => d.id === id)
                              return (
                                d && (
                                  <div key={id} className="line">
                                    {d.name}
                                    <span>
                                      {typeof v === 'boolean'
                                        ? v
                                          ? '开启'
                                          : '关闭'
                                        : v + devices[id][2]}
                                    </span>
                                  </div>
                                )
                              )
                            })
                          )}
                          <button
                            className="primary"
                            onClick={() => run(key)}
                            disabled={
                              pending ||
                              !write ||
                              (real && !data.presets.find((p) => p.key === key)?.available)
                            }
                          >
                            执行场景
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                  {tab === 2 && (
                    <div className="panel context">
                      <h3>
                        <SlidersHorizontal />
                        管家偏好
                      </h3>
                      <label>
                        你的称呼
                        <input
                          placeholder="例如，小林"
                          maxLength={16}
                          value={p.nickname}
                          onChange={(e) => change({ nickname: e.target.value })}
                        />
                      </label>
                      <label>
                        对话风格与要求{!model && <small>接入大模型后生效</small>}
                        <textarea
                          rows={2}
                          maxLength={500}
                          value={p.persona}
                          onChange={(e) => change({ persona: e.target.value })}
                        />
                      </label>
                      <div className="prefs">
                        {(['temperature', 'brightness'] as const).map((key, i) => (
                          <label key={key}>
                            {i ? '主灯亮度' : '空调温度'}
                            <b>
                              {p[key]}
                              {i ? '%' : '°C'}
                            </b>
                            <input
                              type="range"
                              min={i ? 1 : 16}
                              max={i ? 100 : 30}
                              value={p[key]}
                              onChange={(e) => change({ [key]: Number(e.target.value) })}
                            />
                          </label>
                        ))}
                      </div>
                      <div className="line">
                        <div>
                          对话记忆<small>将本页最近 8 条消息用于下一轮对话</small>
                        </div>
                        <Switch
                          label="对话记忆"
                          on={p.history}
                          onClick={() => change({ history: !p.history })}
                        />
                      </div>
                      <div className="line">
                        <div>
                          允许 AI 控制设备
                          <small>
                            {write ? '关闭后，管家与 MCP 客户端只能查询状态' : '家庭中控当前为只读'}
                          </small>
                        </div>
                        <Switch
                          label="允许 AI 控制设备"
                          on={p.control}
                          onClick={() => change({ control: !p.control })}
                        />
                      </div>
                      <div className="flex items-center gap-4">
                        <button
                          className="primary"
                          onClick={() => act('profile', p)}
                          disabled={!draft || pending}
                        >
                          <Check size={17} />
                          保存设置
                        </button>
                        {draft && <button onClick={() => setDraft(undefined)}>撤销修改</button>}
                      </div>
                    </div>
                  )}
                  {tab === 3 && (
                    <div className="panel logs">
                      {data.logs.length === 0 ? (
                        <div className="empty">
                          <History />
                          暂无操作记录<p>控制设备或执行场景后，记录将显示在这里。</p>
                        </div>
                      ) : (
                        data.logs.map((log, i) => (
                          <div key={i} className="line">
                            <div>
                              {log.text}
                              <small>{log.source}</small>
                            </div>
                            <time>{new Date(log.time).toLocaleString('zh-CN', { hour12: false })}</time>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </section>
              )}
            </section>
          </main>
          {modal && (
            <div
              className="overlay modal"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setModal('')
              }}
            >
              <section className="panel dialog" role="dialog" aria-modal="true">
                <button className="icon exit" aria-label="关闭" onClick={() => setModal('')}>
                  <X />
                </button>
                {device ? (
                  <>
                    <DeviceIcon d={device} />
                    <h2>{device.name}</h2>
                    <p>
                      {device.room} · {status(device)}
                    </p>
                    <div className="line">
                      <div className="flex items-center gap-2">
                        <Power size={18} />
                        设备开关
                      </div>
                      <Switch
                        label="设备开关"
                        on={device.on}
                        disabled={pending || !write || device.offline}
                        onClick={() => toggle(device)}
                      />
                    </div>
                    {!!devices[device.id][4] && (
                      <>
                        <label>
                          {
                            { light: '亮度', climate: '温度', cover: '开合程度', fan: '风速' }[
                              device.domain
                            ]
                          }
                          <b>
                            {value}
                            {devices[device.id][2]}
                          </b>
                          <input
                            type="range"
                            min={devices[device.id][3]}
                            max={devices[device.id][4]}
                            value={value}
                            disabled={!write || device.offline}
                            onChange={(e) => adjust(+e.target.value)}
                          />
                        </label>
                        <button
                          className="primary"
                          disabled={pending || !write || device.offline}
                          onClick={() => act('device', { id: device.id, value })}
                        >
                          {!device.on && value ? '开启并应用' : '应用设置'}
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <h2>连接设置</h2>
                    <div className="line">
                      家庭中控<span>{real ? 'Home Assistant' : '模拟家庭'}</span>
                    </div>
                    <div className="line">
                      模型服务<span>{model || '离线指令解析'}</span>
                    </div>
                    <div className="line">
                      MCP 工具<span>{profile.control && write ? '查询与控制' : '仅查询'}</span>
                    </div>
                    <div className="line">
                      本机地址<span>{location.host}/mcp</span>
                    </div>
                    <p>
                      在项目的 .env 文件中配置 Home Assistant
                      或兼容工具调用的模型，重启服务后生效。接入步骤见 README.md。
                    </p>
                    <button
                      className="primary"
                      onClick={() => {
                        setModal('')
                        selectTab(2)
                      }}
                    >
                      管理 AI 上下文
                      <ChevronRight size={16} />
                    </button>
                  </>
                )}
              </section>
            </div>
          )}
        </>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
