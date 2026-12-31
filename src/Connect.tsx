import { useState } from 'react'
import { Lightbulb, ChevronRight } from 'lucide-react'
import { request, type Data } from './types'

type Light = { id: string; name: string; on: boolean }
type Discovery = { ticket: string; lights: Light[]; allowWrite: boolean; simulated: boolean }
type Choice = { found: Discovery; light?: Light }
type Finish = (answer: string, state?: Data) => void

export function usePairing(finish: Finish) {
  const [choice, set] = useState<Choice>()
  function found(result: Discovery) {
    set({ found: result })
    const n = result.lights.length
    finish(
      (result.simulated ? '模拟家庭里' : '家里') +
        '有 ' +
        n +
        ' 盏灯在线。' +
        (n === 1
          ? '要接入' + result.lights[0].name + '吗？'
          : '想先接哪一盏？说名字或点一下就好。'),
    )
  }
  async function respond(text: string, id?: string) {
    if (!choice) return
    const { found: result, light } = choice
    const t = text.replace(/[。，！!？?\s]/g, '')
    if (/^(?:算了|不用了?|取消|退出模拟|先不了|不接了|稍后再说|退出)$/.test(t)) {
      set(undefined)
      finish('好，先不接。需要的时候再叫我。')
      return
    }
    if (!light) {
      const name = t.replace(/^(?:我要|就选|想接入|接入|我选|选择|选|就|要)/, '').replace(/吧$/, '')
      const matches = result.lights.filter((l) =>
        id ? id === l.id : l.name.replace(/\s/g, '') === name,
      )
      if (!id && result.lights.length === 1 && /^(好|好的|是|可以)$/.test(t))
        matches.push(result.lights[0])
      const selected = matches.length === 1 ? matches[0] : undefined
      if (!selected) {
        finish(
          matches.length > 1
            ? '有几盏灯叫这个名字，点一下你指的那盏吧。'
            : '没选到这盏灯。可以点“全部灯”，或说“取消”。',
        )
        return
      }
      set({ found: result, light: selected })
      finish(
        selected.name +
          (selected.on ? '现在亮着。' : '现在关着。') +
          (result.allowWrite
            ? '只看状态，还是允许我控制它？接入时不会开关灯。'
            : '现在只允许查看，确认接入吗？'),
      )
      return
    }
    if (/^(换一盏|重选|返回|换一个)$/.test(t)) {
      found(result)
      return
    }
    const write = /^(允许控制|允许你控制|可以控制|授权控制)$/.test(t)
    if ((!write && !/^(只看状态|只读|只看|只查看)$/.test(t)) || (write && !result.allowWrite)) {
      finish('我还没接入' + light.name + '。请明确选择权限，或者说“取消”。')
      return
    }
    try {
      const { answer, ...state } = await request('connect/confirm', {
        ticket: result.ticket,
        entity: light.id,
        write,
      })
      finish(answer, state)
    } finally {
      set(undefined)
    }
  }
  return { choice, found, respond }
}

export function LightList({ lights, choose }: { lights: Light[]; choose: (light: Light) => void }) {
  const [q, search] = useState('')
  const visible = lights.filter((l) =>
    (l.name + ' ' + l.id).toLowerCase().includes(q.toLowerCase().trim()),
  )
  return (
    <div className="pairing">
      <input
        aria-label="找一盏灯"
        placeholder="输入灯的名字"
        type="search"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {visible.length === 0 && <p>没找到这盏灯，换个名字试试。</p>}
      {visible.map((l) => (
        <button className="menu-row" key={l.id} onClick={() => choose(l)}>
          <Lightbulb color={l.on ? '#ffe298' : undefined} />
          <div>
            {l.name}
            <small>
              {l.on ? '亮着' : '已关'} · {l.id}
            </small>
          </div>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
}

export function Connect({ done }: { done: (found: Discovery) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <form
      className="pairing"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const form = new FormData(e.currentTarget)
        setBusy(true)
        setError('')
        try {
          done(
            await request('connect/discover', { url: form.get('url'), token: form.get('token') }),
          )
        } catch (err) {
          setError((err as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <p>
        先确认你在 Home Assistant 里能开关这盏灯。还没装好？
        <a href="https://www.home-assistant.io/installation/" target="_blank" rel="noreferrer">
          查看安装说明
        </a>
      </p>
      <label>
        Home Assistant 地址
        <input required type="url" name="url" placeholder="http://homeassistant.local:8123" />
      </label>
      <label>
        长期访问令牌
        <input
          required
          name="token"
          type="password"
          autoComplete="off"
          placeholder="只在这里粘贴"
        />
      </label>
      <p>
        在 Home Assistant 的个人资料 → 安全中创建令牌。请核对地址，优先使用
        HTTPS。令牌拥有该账号的权限，确认后保存在运行小栖的电脑上，不发给模型。
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="sheet-action" disabled={busy}>
        {busy ? '正在查找…' : '查找在线的灯'}
      </button>
    </form>
  )
}
