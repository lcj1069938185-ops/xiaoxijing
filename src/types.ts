export type Device = {
  id: string
  name: string
  room: string
  domain: string
  on: boolean
  value?: number
  offline?: boolean
  paired?: boolean
}
export type Profile = {
  nickname: string
  persona: string
  temperature: number
  brightness: number
  history: boolean
  control: boolean
}
export type Data = {
  studio?: string | null
  presets: { key: string; name: string; id: string; available: boolean }[]
  agent: {
    sensors: { temperature?: number; pm25?: number; sleep?: boolean; lux?: number }
    pending: null | { id: string; kind: string; verb: string; message: string }
    memory: {
      autoShade: boolean
      temps: number[]
      feedback: Record<string, { yes: number; no: number }>
    }
    last: null | { message: string; at: number }
  }
  devices: Device[]
  profile: Profile
  environment: null | { temperature: number; humidity: number; air: string }
  speech: {input: boolean; output: boolean}
  preview: boolean
  canPair: boolean
  simulated: boolean
  real: boolean
  write: boolean
  model: string | null
  scenes: Record<string, Record<string, boolean | number>>
  logs: { text: string; source: string; time: number }[]
}
export type Message = {
  role: 'user' | 'assistant'
  content: string
  trace?: { name: string; args: Record<string, unknown> }[]
}
export const status = (d: Device) => {
  if (d.offline) return '不可用'
  if (!d.on) return '已关闭'
  if (d.value == null) return '已开启'
  if (d.domain === 'light') return '亮度 ' + d.value + '%'
  if (d.domain === 'cover') return '开合 ' + d.value + '%'
  if (d.domain === 'climate') return '设定 ' + d.value + '°C'
  if (d.domain === 'fan')
    return ['', '低速 · 1 档', '中速 · 2 档', '高速 · 3 档'][d.value] || '已开启'
  return '已开启'
}
let mode = ''
let generation = 0
export async function request(path: string, body?: unknown) {
  const started = generation
  const r = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Qijing-Mode': mode },
          body: JSON.stringify(body),
        }
      : {},
  )
  const response = await r.json()
  if (started !== generation) throw new DOMException('连接已切换', 'AbortError')
  if (path === 'connect/confirm' && r.ok) generation++
  if (!r.ok) throw Error(response.error || '请求失败，请重试')
  if (typeof response.real === 'boolean')
    mode = response.simulated ? 'simulated' : response.real ? 'connected' : 'empty'
  return response
}
