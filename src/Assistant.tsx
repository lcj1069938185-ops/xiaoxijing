import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import {
  ArrowUp,
  Box,
  History,
  Volume2,
  VolumeX,
  Mic,
  Square,
  X,
  Settings2,
  Sparkles,
  House,
  BrainCircuit,
  Video,
  ChevronRight,
  Wind,
  Sunrise,
  ThermometerSnowflake,
  Leaf,
  Trash2,
  Activity,
  BookHeart,
  SlidersHorizontal,
} from 'lucide-react'
import { Pixel, Field, type Gaze } from './Pixel'
import { type Data, type Message, request } from './types'
import { track } from './vision'
import { Hub } from './Hub'
const Space = lazy(() => import('./Space'))
const names: Record<string, string> = {
  hub: 'Home Assistant',
  demo: '情境体验',
  history: '对话记录',
  menu: '我的家',
  space: '三维空间',
  memory: '小栖的记忆',
  camera: '视线跟随',
}
const labels: Record<string, string> = {
  air: '书房净化',
  cold: '客厅调温',
  sun: '睡眠遮光',
  learn: '温度偏好',
}
type Recognition = {
  lang: string
  start: () => void
  stop: () => void
  onresult: (e: { results: { transcript: string }[][] }) => void
  onerror: () => void
  onend: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}
export function Assistant({
  data,
  update,
  notify,
  greeting,
  refresh,
  hidden,
  offline,
  open,
}: {
  data: Data
  update: (d: Data) => void
  notify: (s: string) => void
  greeting: string
  refresh: () => void
  hidden: boolean
  offline: boolean
  open: (i: number) => void
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, listen] = useState(false)
  const [voice, setVoice] = useState(false)
  const [speaking, speak] = useState(false)
  const [panel, panelTo] = useState('')
  const [play, setPlay] = useState('')
  const [gaze, setGaze] = useState<Gaze | null>(null)
  const [camera, setCamera] = useState(false)
  const { pending: plan, memory, sensors, last } = data.agent
  const [receipt, setReceipt] = useState('')
  const [confirm, setConfirm] = useState(false)
  const speech = useRef<Recognition | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const lastSeen = useRef(last?.at)
  useEffect(() => {
    if (last && last.at !== lastSeen.current) {
      setReceipt(last.message)
      lastSeen.current = last.at
    }
  }, [last])
  useEffect(() => {
    if (!camera || hidden) return
    if (!navigator.mediaDevices) {
      notify('当前浏览器无法使用摄像头')
      setCamera(false)
      return
    }
    const controller = new AbortController()
    track(controller.signal, setGaze).catch(() => {
      if (!controller.signal.aborted) {
        notify('摄像头或检测模型不可用，请检查权限')
        setCamera(false)
      }
    })
    const hide = () => {
      if (document.hidden) setCamera(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      controller.abort()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [camera, hidden])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') panelTo('')
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  useEffect(() => {
    setConfirm(false)
    if (panel === 'history' && end.current) end.current.scrollTop = end.current.scrollHeight
  }, [panel])
  useEffect(() => {
    if (!play) return
    const t = setTimeout(() => setPlay(''), 2600)
    return () => clearTimeout(t)
  }, [play])
  const say = (s: string) => {
    if (!('speechSynthesis' in window)) return notify('当前浏览器不支持朗读')
    speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(s)
    utter.lang = 'zh-CN'
    utter.onstart = () => speak(true)
    utter.onend = () => speak(false)
    utter.onerror = () => speak(false)
    speechSynthesis.speak(utter)
  }
  async function send(text: string) {
    if (!text.trim() || busy) return
    setInput('')
    setReceipt('')
    setPlay('')
    setBusy(true)
    setMessages((m) => [...m, { role: 'user', content: text }])
    try {
      const { answer, trace, ...state } = await request('chat', {
        text,
        proposalId: plan?.id,
        history: data.profile.history
          ? messages.slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 4000) }))
          : [],
      })
      setMessages((m) => [...m, { role: 'assistant', content: answer, trace }])
      update(state)
      setReceipt(answer)
      if (voice) say(answer)
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: (e as Error).message }])
      setReceipt((e as Error).message)
      notify((e as Error).message)
      refresh()
    } finally {
      setBusy(false)
    }
  }
  function record() {
    if (listening) {
      speech.current?.stop()
      return
    }
    const w = window as SpeechWindow
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Recognition) return notify('当前浏览器不支持语音输入，请使用文字')
    const rec = new Recognition()
    speech.current = rec
    rec.lang = 'zh-CN'
    rec.onresult = (e) => setInput(e.results[0][0].transcript.slice(0, 500))
    rec.onerror = () => notify('语音识别不可用，请检查麦克风和浏览器权限')
    rec.onend = () => listen(false)
    try {
      rec.start()
      listen(true)
    } catch {
      listen(false)
      notify('无法启动语音识别')
    }
  }

  async function action(path: string, body: unknown) {
    if (busy) return
    setBusy(true)
    try {
      const r = await request('agent/' + path, body)
      update(r)
      panelTo('')
      setPlay('')
      const msg = r.agent.pending?.message || r.answer || r.agent.last?.message
      setReceipt(msg || '家里的读数恢复正常了。')
      if (msg) setMessages((m) => [...m, { role: 'assistant', content: msg }])
      if (voice && !r.agent.sensors.sleep && msg) say(msg)
    } catch (e) {
      notify((e as Error).message)
      refresh()
    } finally {
      setBusy(false)
    }
  }
  const decide = (choice: string) => plan && action('decision', { id: plan.id, choice })
  async function runPreset(key: string) {
    if (busy) return
    setBusy(true)
    try {
      const r = await request('scene', { scene: key })
      update(r)
      panelTo('')
      const result = r.real
        ? '已向 Home Assistant 提交「' + r.result.scene + '」，请以实际状态为准。'
        : r.result.scene + '已执行。'
      setReceipt(result)
      setMessages((m) => [...m, { role: 'assistant', content: result }])
    } catch (e) {
      notify((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const destination = (i: number) => {
    panelTo('')
    setCamera(false)
    speech.current?.stop()
    open(i)
  }
  const show = (name: string) => () => panelTo(name)
  const intro = greeting + '，' + (data.profile.nickname || '我是小栖')
  const normal = data.real
    ? '我在这里，随时可以帮你照看家。'
    : '家里 ' +
      sensors.temperature +
      '°C，' +
      (sensors.pm25! > 35 ? '书房的 PM2.5 有点高。' : '空气清新。') +
      ' 今天想聊点什么？'
  const sleep = !!sensors.sleep
  const headline = busy
    ? '让我看看…'
    : listening
      ? '我在听'
      : plan
        ? '有件事想问你'
        : play || (receipt ? '小栖' : intro)
  const description = busy
    ? '正在确认家里的情况'
    : listening
      ? '说完后，确认文字再发送。'
      : plan?.message || receipt || (play ? '和你在一起，很开心。' : normal)
  const mood = busy
    ? 'thinking'
    : speaking || listening
      ? 'talk'
      : plan
        ? 'ask'
        : play
          ? 'happy'
          : sleep
            ? 'sleep'
            : 'idle'
  return (
    <div className="companion" hidden={hidden}>
      {!hidden && <Field active={speaking || listening || busy} />}
      <div className="topbar">
        <button
          className="identity"
          onClick={() => {
            setReceipt('')
            setPlay('')
          }}
          title="回到问候"
        >
          <img src="/icon.svg" />
          栖境
        </button>
        <span className="agent-state">
          <i />
          {offline ? '连接中断' : camera ? (gaze ? '正在看你' : '寻找人脸') : '小栖在线'}
        </span>
        <div className="tools">
          {camera && (
            <button title="关闭摄像头" className="active" onClick={() => setCamera(false)}>
              <Video />
            </button>
          )}
          <button
            title={voice ? '关闭语音播报' : '开启语音播报'}
            onClick={() => {
              if (voice) {
                window.speechSynthesis?.cancel()
                speak(false)
              } else say('我在呢。')
              setVoice(!voice)
            }}
          >
            {voice ? <Volume2 /> : <VolumeX />}
          </button>
          <button title="对话记录" onClick={show('history')}>
            <History />
          </button>
          <button title="我的家" onClick={show('menu')}>
            <Settings2 />
          </button>
        </div>
      </div>
      <div className="stage">
        <Pixel mood={mood} gaze={gaze} tap={() => setPlay('我在呢！')} />
        <div className="dialogue" aria-live="polite">
          <h1>{headline}</h1>
          <p key={description} onClick={receipt && !plan ? show('history') : undefined}>
            {description}
          </p>
        </div>
      </div>
      <div className="dock">
        {plan ? (
          <div className="chips decisions">
            <button onClick={() => decide('no')} disabled={busy}>
              先不用
            </button>
            <button className="accept" onClick={() => decide('yes')} disabled={busy}>
              {plan.verb}
            </button>
            {plan.kind === 'sun' && (
              <button disabled={busy} onClick={() => decide('always')}>
                以后自动遮光
              </button>
            )}
          </div>
        ) : (
          <div className="chips">
            <button onClick={() => send('家里怎么样')}>
              <Activity />
              家里怎么样
            </button>
            <button onClick={show('space')}>
              <Box />
              三维空间
            </button>
            <button onClick={show(data.real ? 'hub' : 'demo')}>
              <Sparkles />
              {data.real ? 'HA 预设' : '情境体验'}
            </button>
          </div>
        )}
        <form
          className="talkbox"
          onSubmit={(e) => {
            e.preventDefault()
            send(input)
          }}
        >
          <button
            type="button"
            className={listening ? 'active' : ''}
            title={listening ? '结束录音' : '语音输入'}
            onClick={record}
            disabled={busy}
          >
            {listening ? <Square /> : <Mic />}
          </button>
          <input
            aria-label="对话内容"
            readOnly={busy}
            placeholder={listening ? '正在聆听…' : '和小栖说点什么…'}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={500}
          />
          <button title="发送" disabled={!input.trim() || busy} className="talk-send">
            <ArrowUp />
          </button>
        </form>
        <button className="demo-info" onClick={show('hub')}>
          <House size={13} />
          {data.real ? 'Home Assistant' : '模拟家庭'}
          <span>·</span>
          {data.model || '本地模式'}
        </button>
      </div>
      {panel && (
        <div
          className="veil"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) panelTo('')
          }}
        >
          <section
            role="dialog"
            aria-label={names[panel]}
            className={'sheet ' + (panel === 'space' ? 'wide' : '')}
          >
            <div className="sheet-title">
              <h2>{names[panel]}</h2>
              <button title="关闭" onClick={show('')}>
                <X />
              </button>
            </div>
            {panel === 'hub' && <Hub data={data} run={runPreset} />}
            {panel === 'menu' && (
              <>
                <button className="menu-row" onClick={show('hub')}>
                  <Activity />
                  Home Assistant
                  <ChevronRight />
                </button>
                <p>
                  {data.real ? 'Home Assistant' : '模拟家庭'} · {data.model || '离线指令解析'} ·{' '}
                  {data.write && data.profile.control ? '允许控制' : '仅查询'}
                </p>
                <button className="menu-row" onClick={() => destination(0)}>
                  <House />
                  家庭中控
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={show('memory')}>
                  <BookHeart />
                  小栖的记忆
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={() => destination(2)}>
                  <BrainCircuit />
                  AI 上下文
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={show('camera')}>
                  <Video />
                  视线跟随
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={() => destination(3)}>
                  <History />
                  操作记录
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={show('space')}>
                  <Box />
                  三维空间
                  <ChevronRight />
                </button>
                {!data.real && (
                  <button className="menu-row" onClick={show('demo')}>
                    <Sparkles />
                    情境体验
                    <ChevronRight />
                  </button>
                )}
              </>
            )}
            {panel==='space'&&data.studio&&<><a className="menu-row" href={data.studio+'/?map'} target="_blank" rel="noreferrer">打开全屏设备地图 <ChevronRight/></a><iframe title="家庭设备地图" src={data.studio+'/?map'} style={{border:0,width:'100%',height:'62vh',borderRadius:14}}/></>}
            {panel === 'space' && !data.studio && (
              <Suspense fallback={<p>正在打开空间…</p>}>
                <Space devices={data.devices} />
              </Suspense>
            )}
            {panel === 'demo' && (
              <>
                <p>选择一个模拟情境，载入传感器读数与对应设备的初始状态。只影响模拟家庭。</p>
                {!data.profile.control && <p>已关闭 AI 控制，开启后可体验主动建议。</p>}
                <button className="menu-row" onClick={() => action('demo', { kind: 'air' })}>
                  <Wind />
                  <div>
                    书房空气变差<small>PM2.5 升到 86 μg/m³，净化器关闭</small>
                  </div>
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={() => action('demo', { kind: 'cold' })}>
                  <ThermometerSnowflake />
                  <div>
                    客厅降温<small>室温下降到 16°C，空调关闭</small>
                  </div>
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={() => action('demo', { kind: 'sun' })}>
                  <Sunrise />
                  <div>
                    清晨还在睡觉<small>睡眠中，卧室 1250 lx，窗帘敞开</small>
                  </div>
                  <ChevronRight />
                </button>
                <button className="menu-row" onClick={() => action('demo', { kind: 'normal' })}>
                  <Leaf />
                  <div>
                    恢复日常读数<small>保留当前设备状态与记忆</small>
                  </div>
                  <ChevronRight />
                </button>
              </>
            )}
            {panel === 'camera' && (
              <>
                <p>
                  开启后，浏览器使用本机摄像头检测人脸位置，让小栖的眼睛跟着你移动。画面只在本页处理，不保存、不上传，也不判断身份。
                </p>
                <p>切换标签页或进入中控后自动关闭，也可以点击右上角的摄像头随时停止。</p>
                <button
                  className="sheet-action"
                  onClick={() => {
                    panelTo('')
                    setCamera(!camera)
                  }}
                >
                  {camera ? '关闭摄像头' : '开启摄像头'}
                </button>
              </>
            )}
            {panel === 'memory' && (
              <>
                <p>我会留意你最近三次主动设置的温度。只有你点头，我才把它记成回家偏好。</p>
                <div className="sense-line">
                  回家偏好
                  <span>
                    {data.profile.temperature}°C · 主灯 {data.profile.brightness}%
                  </span>
                </div>
                <div className="sense-line">
                  最近调温<span>{memory.temps.map((t) => t + '°C').join(' / ') || '暂无记录'}</span>
                </div>
                <div className="sense-line">
                  睡眠时强光遮挡<span>{memory.autoShade ? '自动执行' : '每次询问'}</span>
                </div>
                {Object.entries(memory.feedback).map(([k, v]) => (
                  <div key={k} className="sense-line">
                    {labels[k]}
                    <span>
                      同意 {v.yes} 次 · 拒绝 {v.no} 次
                    </span>
                  </div>
                ))}
                <button className="menu-row" onClick={() => destination(2)}>
                  <SlidersHorizontal />
                  修改偏好与权限
                  <ChevronRight />
                </button>
                <button
                  className="sheet-action"
                  onClick={() => (confirm ? action('forget', {}) : setConfirm(true))}
                >
                  {confirm ? '再次点击，确认清除' : '清除学习记录并撤销遮光授权'}
                </button>
              </>
            )}
            {panel === 'history' && (
              <>
                <div className="thread" ref={end}>
                  {!messages.length && <p>还没有对话，试试问我“家里怎么样”。</p>}
                  {messages.map((m, i) => (
                    <div key={i} className={'bubble ' + m.role}>
                      {m.content}
                      {!!m.trace?.length && (
                        <details>
                          <summary>MCP · {m.trace.length} 次调用</summary>
                          {m.trace.map((t, j) => (
                            <div key={j}>
                              {t.name} {JSON.stringify(t.args)}
                            </div>
                          ))}
                        </details>
                      )}
                    </div>
                  ))}
                </div>
                {!!messages.length && (
                  <button
                    className="sheet-action"
                    disabled={busy}
                    onClick={() => {
                      setMessages([])
                      setReceipt('')
                      panelTo('')
                      window.speechSynthesis?.cancel()
                    }}
                  >
                    <Trash2 size={16} />
                    清空对话
                  </button>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
