import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import {
  Lightbulb,
  ArrowUp,
  Volume2,
  VolumeX,
  Mic,
  Square,
  X,
  Video,
  ChevronRight,
  Wind,
  Sunrise,
  ThermometerSnowflake,
  Leaf,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react'
import { Pixel, Field, type Gaze } from './Pixel'
import { type Data, type Message, request } from './types'
import { useVoice } from './useVoice'
import { track } from './vision'
import { Connect, LightList, usePairing } from './Connect'
import { Hub } from './Hub'
const Space = lazy(() => import('./Space'))
const names: Record<string, string> = {
  hub: 'Home Assistant',
  demo: '情境体验',
  history: '对话记录',
  connect: '一起接入第一盏灯',
  lights: '选一盏灯',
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
  const speechConfig = data.speech ?? { input: false, output: false }
  const audio = useVoice(speechConfig, hidden, notify)
  const { listening, voice, speaking, recognizing, say } = audio
  const [panel, panelTo] = useState('')
  const [play, setPlay] = useState('')
  const [gaze, setGaze] = useState<Gaze | null>(null)
  const [camera, setCamera] = useState(false)
  const { pending: plan, memory, sensors, last } = data.agent
  const [restoreId, setRestoreId] = useState<string>()
  const [receipt, setReceipt] = useState('')
  const [confirm, setConfirm] = useState(false)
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
  const pairing = usePairing((answer, state) => {
    if (state) update(state)
    setMessages((m) => [...m, { role: 'assistant', content: answer }])
    setReceipt(answer)
    if (voice) say(answer)
  })
  const choice = pairing.choice
  async function send(text: string, lightId?: string) {
    if (!text.trim() || busy || listening) return
    if (/eyJ[\w-]+\.[\w-]+\.[\w-]+|^Bearer\s+|^sk-[a-zA-Z0-9_-]{16,}/i.test(text.trim())) {
      setInput('')
      notify('请不要在对话中发送密钥。说“接入我家的灯”后，在授权框里填写。')
      return
    }
    text = text.trim()
    audio.stop()
    const command = text.replace(/[。！!？?]+$/, '')
    const spoken = audio.command(command)
    if (spoken) {
      setInput('')
      setReceipt(spoken)
      setMessages((m) => [
        ...m,
        { role: 'user', content: text },
        { role: 'assistant', content: spoken },
      ])
      return
    }
    const panels: Record<string, string> = {
      看看家里的布局: 'space',
      三维空间: 'space',
      看看户型: 'space',
      对话记录: 'history',
      视线跟随: 'camera',
      情境体验: 'demo',
      查看预设: 'hub',
      查看记忆: 'memory',
    }
    if (choice && command === '全部灯' && !choice.light) {
      setInput('')
      panelTo('lights')
      return
    }
    const view = !choice && panels[command]
    if (typeof view === 'string' && !(view === 'demo' && (data.real || data.canPair))) {
      setInput('')
      panelTo(view)
      return
    }
    if (!choice && !data.preview && (command === '家庭中控' || command === '修改偏好与权限')) {
      setInput('')
      destination(command === '家庭中控' ? 0 : 2)
      return
    }
    setInput('')
    setReceipt('')
    setPlay('')
    setBusy(true)
    setMessages((m) => [...m, { role: 'user', content: text }])
    try {
      if (choice) {
        await pairing.respond(text, lightId)
        return
      }
      const {
        answer,
        trace,
        panel: nextPanel,
        restoreId: restore,
        reload,
        ...state
      } = await request('chat', {
        text,
        proposalId: plan?.id,
        restoreId,
        history: data.profile.history
          ? messages
              .slice(-8)
              .map(({ role, content }) => ({ role, content: content.slice(0, 4000) }))
          : [],
      })
      setRestoreId(restore)
      if (reload) return location.reload()
      if (nextPanel === 'simulate') {
        pairing.found(await request('connect/discover', { simulate: true }))
        return
      }
      if (nextPanel) panelTo(nextPanel)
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
  const confirmSpeech =
    !!(choice && !choice.found.simulated) || (data.real && !data.simulated && data.write)
  function record() {
    void audio.record((text) => {
      if (text.length > 500 || input || confirmSpeech) {
        setInput((input + text).slice(0, 500))
        if (text.length + input.length > 500) notify('文字过长，请核对后分段发送。')
      } else void send(text)
    })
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
    audio.stop()
    open(i)
  }
  const show = (name: string) => () => panelTo(name)
  const intro = greeting + '，' + (data.profile.nickname || '我是小栖')
  const normal = !data.real
    ? data.preview
      ? '我还没连上任何设备。一起找一盏模拟灯，试试怎么开关它吧。'
      : '还没连上家里的设备。我们可以先用模拟灯试一试，或者一起接入你家的灯。'
    : data.devices.length === 1
      ? (data.devices[0].offline ? '我暂时读不到' : '我能看到') +
        data.devices[0].name +
        (data.devices[0].offline
          ? '，一起检查一下连接吧。'
          : data.write && data.profile.control
            ? '了。想试试开关它吗？'
            : '了。目前我只能查看。')
      : '我在呢。想知道我接入了哪些设备，直接问我就好。'
  const lamp = data.devices.length === 1 && data.devices[0].paired ? data.devices[0] : null
  const sleep = !!sensors.sleep
  const headline = recognizing
    ? '让我听听…'
    : busy
      ? '让我看看…'
      : listening
        ? '我在听'
        : plan
          ? '有件事想问你'
          : play || (receipt ? '小栖' : intro)
  const description = recognizing
    ? '正在把语音转成文字，点方块可以取消。'
    : busy
      ? '正在确认家里的情况'
      : listening
        ? speechConfig.input
          ? '说完点方块结束录音，最长 30 秒。'
          : confirmSpeech
            ? '说完请确认文字，再点发送。'
            : '说完我就会回复你。'
        : plan?.message || receipt || (play ? '和你在一起，很开心。' : normal)
  const mood =
    busy || recognizing
      ? 'thinking'
      : listening
        ? 'listen'
        : speaking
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
      {!hidden && <Field active={speaking || listening || busy} paused={!!panel} />}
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
          {(speaking || audio.loading) && (
            <button title="停止本次朗读" onClick={audio.stop}>
              <Square size={16} />
            </button>
          )}
          {camera && (
            <button title="关闭摄像头" className="active" onClick={() => setCamera(false)}>
              <Video />
            </button>
          )}
          <button
            title={voice ? '关闭语音播报' : '开启语音播报'}
            onClick={() => {
              audio.toggle(!voice)
              if (!voice) say('我在呢。')
            }}
          >
            {voice ? <Volume2 /> : <VolumeX />}
          </button>
        </div>
      </div>
      <div className="stage">
        <Pixel mood={mood} gaze={gaze} tap={() => setPlay('我在呢！')} />
        <div className="dialogue" aria-live="polite">
          <h1>{headline}</h1>
          {lamp && !busy && !choice && !listening && !recognizing && (
            <div className={'lamp-reading' + (lamp.on && !lamp.offline ? ' lit' : '')}>
              <Lightbulb size={15} aria-hidden="true" />
              <span>{lamp.name}</span>
              <strong>
                {lamp.offline
                  ? '离线'
                  : !lamp.on
                    ? '已关'
                    : lamp.value == null
                      ? '已开'
                      : lamp.value + '%'}
              </strong>
              {lamp.on && lamp.value != null && !lamp.offline && (
                <i>
                  <b style={{ width: lamp.value + '%' }} />
                </i>
              )}
            </div>
          )}
          <p key={description} onClick={receipt && !plan ? show('history') : undefined}>
            {description}
          </p>
        </div>
      </div>
      <div className="dock">
        {restoreId ? (
          <div className="chips">
            <button disabled={busy || listening} onClick={() => send('取消')}>
              继续只读
            </button>
            <button disabled={busy || listening} onClick={() => send('确认恢复控制')}>
              确认恢复控制
            </button>
          </div>
        ) : choice ? (
          <div className="chips pairing-choices">
            {choice.light ? (
              <>
                <button disabled={busy || listening} onClick={() => send('换一盏')}>
                  换一盏
                </button>
                <button disabled={busy || listening} onClick={() => send('只看状态')}>
                  只看状态
                </button>
                {choice.found.allowWrite && (
                  <button
                    className="accept"
                    disabled={busy || listening}
                    onClick={() => send('允许控制')}
                  >
                    允许控制
                  </button>
                )}
              </>
            ) : (
              <>
                {choice.found.lights.slice(0, 2).map((l) => (
                  <button
                    key={l.id}
                    disabled={busy || listening}
                    onClick={() => send(l.name, l.id)}
                  >
                    {l.name}
                  </button>
                ))}
                <button disabled={busy || listening} onClick={show('lights')}>
                  全部灯
                </button>
              </>
            )}
          </div>
        ) : plan ? (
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
            {!data.real && data.canPair && (
              <>
                <button disabled={busy || listening} onClick={() => send('模拟接入')}>
                  先试试模拟灯
                </button>
                {!data.preview && (
                  <button disabled={busy || listening} onClick={() => send('接入一盏灯')}>
                    接入我家的灯
                  </button>
                )}
              </>
            )}
            {data.real &&
              data.devices.length === 1 &&
              !data.devices[0].offline &&
              data.write &&
              data.profile.control && (
                <>
                  <button
                    disabled={busy || listening}
                    onClick={() => send(data.devices[0].on ? '关灯' : '开灯')}
                  >
                    {data.devices[0].on ? '关灯' : '开灯'}
                  </button>
                  {data.devices[0].on && data.devices[0].value != null && (
                    <button disabled={busy || listening} onClick={() => send('再暗一点')}>
                      再暗一点
                    </button>
                  )}
                </>
              )}
            {data.real && data.write && !data.profile.control && (
              <button disabled={busy || listening} onClick={() => send('恢复控制')}>
                恢复控制
              </button>
            )}
            {data.simulated && (
              <button disabled={busy || listening} onClick={() => send('退出模拟')}>
                退出模拟
              </button>
            )}
            {data.real && !receipt && !data.simulated && (
              <button disabled={busy || listening} onClick={() => send('你能控制哪些设备')}>
                你能控制什么？
              </button>
            )}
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
            title={recognizing ? '取消识别' : listening ? '结束录音' : '语音输入'}
            onClick={record}
            disabled={busy}
          >
            {listening || recognizing ? <Square /> : <Mic />}
          </button>
          <input
            aria-label="对话内容"
            readOnly={busy || listening || recognizing}
            placeholder={listening ? '正在聆听…' : '和小栖说点什么…'}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={500}
          />
          <button
            title="发送"
            disabled={!input.trim() || busy || listening || recognizing}
            className="talk-send"
          >
            <ArrowUp />
          </button>
        </form>
        {(speechConfig.output || speechConfig.input) && (
          <small className="ai-voice">
            {[
              speechConfig.output && 'AI 合成声音',
              speechConfig.input && '点麦克风后录音会发送到语音服务',
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        )}
        <div className="demo-info">
          {choice ? (
            <button onClick={() => send('取消')} disabled={busy || listening}>
              {choice.found.simulated ? '模拟家庭' : 'Home Assistant'} · 取消接入
            </button>
          ) : data.simulated ? (
            '模拟家庭 · 不会操作真实设备'
          ) : data.real ? (
            'Home Assistant'
          ) : (
            '还没有接入设备'
          )}
          {data.real && (!data.write || !data.profile.control) && ' · 只读'}
        </div>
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
            {panel === 'connect' && (
              <Connect
                done={(result) => {
                  panelTo('')
                  pairing.found(result)
                }}
              />
            )}
            {panel === 'lights' && choice && (
              <LightList
                lights={choice.found.lights}
                choose={(light) => {
                  panelTo('')
                  void send(light.name, light.id)
                }}
              />
            )}
            {panel === 'space' && data.studio && (
              <>
                <a
                  className="menu-row"
                  href={data.studio + '/?map'}
                  target="_blank"
                  rel="noreferrer"
                >
                  打开全屏设备地图 <ChevronRight />
                </a>
                <iframe
                  title="家庭设备地图"
                  src={data.studio + '/?map'}
                  style={{ border: 0, width: '100%', height: '62vh', borderRadius: 14 }}
                />
              </>
            )}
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
                      audio.stop()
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
