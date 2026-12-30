import { useState, useEffect } from 'react'
import { request, type Data } from './types'
import { House, Workflow, Radio, Layers3, Search, Activity } from 'lucide-react'
type HubView = {
  status: string
  ready: boolean
  unavailable: string[]
  areas: string[]
  floors: string[]
  deviceCount: number
  list: {
    id: string
    domain: string
    name: string
    unit: string
    state: string
    floor?: string
    room: string
    device?: string
    platform?: string
  }[]
  services: string[]
  events: { name: string; value: string; time: number }[]
}
const sectionNames = ['预设', '实体', '实时动态', '服务']
export function Hub({ data, run }: { data: Data; run: (key: string) => void }) {
  const [hub, setHub] = useState<HubView>()
  const [section, go] = useState(0)
  const [q, search] = useState('')
  const [area, choose] = useState('')
  const [error, fail] = useState(false)
  useEffect(() => {
    let stop = false
    async function read() {
      try {
        const r = await request('ha')
        if (!stop) {
          setHub(r)
          fail(false)
        }
      } catch {
        fail(true)
      }
    }
    read()
    const timer = setInterval(read, 3500)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [])
  if (!hub) return <p>{error ? '中控服务不可用' : '正在读取 Home Assistant…'}</p>
  const match = (v: string) => v.toLowerCase().includes(q.trim().toLowerCase())
  const rows = hub.list
    .filter((s) => (!section ? ['scene', 'script', 'automation'].includes(s.domain) : true))
    .filter((s) => !area || s.room === area)
    .filter((s) => match([s.id, s.name, s.device, s.room, s.floor, s.platform].join(' ')))
  if (!data.real)
    return (
      <>
        <p>当前为模拟家庭。连接后可在这里浏览 HA 的楼层、区域、设备、传感器、预设和实时事件。</p>
        <div className="sense-line">
          <span>01</span>设置 HA_URL 和 HA_TOKEN
          <House size={18} />
        </div>
        <div className="sense-line">
          <span>02</span>重启中控，只读发现实体
          <Radio size={18} />
        </div>
        <div className="sense-line">
          <span>03</span>在 HA_PRESETS 绑定场景与脚本
          <Workflow size={18} />
        </div>
        <div className="sense-line">
          <span>04</span>在 HA_SENSORS 关联传感器
          <Activity size={18} />
        </div>
        <p>本机项目的 .env.example 包含配置示例。密钥仅在服务端使用。</p>
        <h3>模拟预设</h3>
        {['回家模式', '离家模式', '观影模式', '睡眠模式'].map((n, i) => (
          <button
            key={n}
            className="menu-row"
            disabled={!data.profile.control}
            onClick={() => run(['home', 'away', 'movie', 'sleep'][i])}
          >
            <Layers3 />
            {n}
            <span style={{ marginLeft: 'auto' }}>体验</span>
          </button>
        ))}
      </>
    )
  return (
    <>
      <p>
        {error ? '中控服务不可用' : hub.status} · {hub.floors.length} 层 · {hub.areas.length} 个区域 ·{' '}
        {hub.deviceCount} 台设备 · {hub.list.length} 个实体
      </p>
      {!!hub.unavailable.length && <p>权限或版本受限，未能读取 {hub.unavailable.join('、')}</p>}
      <div className="space-row">
        {sectionNames.map((n, i) => (
          <button
            key={n}
            className={section === i ? 'picked' : ''}
            onClick={() => {
              go(i)
              choose('')
              search('')
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="ha-search">
        <Search size={16} />
        <input placeholder="搜索名称或实体 ID" value={q} onChange={(e) => search(e.target.value)} />
        {section < 2 && (
          <select aria-label="区域" value={area} onChange={(e) => choose(e.target.value)}>
            <option value="">所有区域</option>
            {[...new Set(hub.list.map((s) => s.room))].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        )}
      </div>
      {section < 2 &&
        rows.slice(0, 150).map((s) => {
          const preset = data.presets.find((p) => p.id === s.id)
          return (
            <div key={s.id} className="sense-line">
              <div>
                {s.name}
                <small>{[s.floor, s.room, s.id].filter(Boolean).join(' · ')}</small>
              </div>
              {section === 0 ? (
                preset ? (
                  <button
                    className="execute"
                    disabled={!data.write || !data.profile.control || !preset.available || !hub.ready}
                    onClick={() => run(preset.key)}
                  >
                    执行
                  </button>
                ) : (
                  <span>未授权</span>
                )
              ) : (
                <span>
                  {s.state} {s.unit}
                </span>
              )}
            </div>
          )
        })}
      {section < 2 && rows.length > 150 && <p>仅显示前 150 项，请搜索或选择区域。</p>}
      {section < 2 && !rows.length && <p>未找到匹配项</p>}
      {section === 2 &&
        (!hub.events.length ? (
          <p>正在等待 HA 状态变化。</p>
        ) : (
          hub.events
            .filter((e) => match(e.name))
            .map((e, i) => (
              <div className="sense-line" key={i}>
                {e.name}
                <span>
                  {e.value} · {new Date(e.time).toLocaleTimeString()}
                </span>
              </div>
            ))
        ))}
      {section === 3 &&
        hub.services.filter(match).map((s) => (
          <div key={s} className="sense-line">
            {s}
          </div>
        ))}
    </>
  )
}
