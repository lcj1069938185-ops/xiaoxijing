import { z } from 'zod'

const presetSchema = z.record(
  z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  z.string().regex(/^(scene|script|automation)\.[a-z0-9_]+$/),
)
const presetDomains = ['scene', 'script', 'automation']
const requests = {
  states: 'get_states',
  services: 'get_services',
  floors: 'config/floor_registry/list',
  areas: 'config/area_registry/list',
  devices: 'config/device_registry/list',
  entities: 'config/entity_registry/list_for_display',
}
const events = [
  'state_changed',
  'area_registry_updated',
  'device_registry_updated',
  'entity_registry_updated',
  'floor_registry_updated',
]
const minimal = (s) => ({
  id: s.entity_id,
  domain: s.entity_id.split('.')[0],
  name: s.attributes?.friendly_name || s.entity_id,
  state: String(s.state).slice(0, 100),
  unit: s.attributes?.unit_of_measurement || '',
  type: s.attributes?.device_class || '',
})
// The full registry is for the local owner UI only. Models receive explicitly named presets only.
export function createHub(env, home) {
  const configured = presetSchema.parse(JSON.parse(env.HA_PRESETS || '{}'))
  const watches = new Set([
    ...Object.values(JSON.parse(env.HA_SENSORS || '{}')),
    ...Object.values(JSON.parse(env.HA_ENTITIES || '{}')),
  ])
  const states = new Map()
  let metadata = {},
    eventsLog = [],
    ws,
    seq = 0,
    backoff = 1000,
    retry,
    debounce,
    heartbeat,
    timeout,
    reload
  let status = home.real ? '等待连接' : '模拟家庭',
    unavailable = [],
    stopped = true,
    ready = false
  const waiting = new Map()
  const presets = () =>
    Object.entries(configured).map(([key, id]) => {
      const s = states.get(id)
      return {
        key,
        id,
        name: s?.name || key,
        available:
          ready &&
          !!s &&
          s.state !== 'unavailable' &&
          (s.domain === 'scene' || s.state !== 'unknown') &&
          !(s.domain === 'automation' && s.state !== 'on'),
      }
    })
  function describe() {
    const areas = new Map((metadata.areas || []).map((a) => [a.area_id, a]))
    const floors = new Map((metadata.floors || []).map((f) => [f.floor_id, f.name]))
    const devices = new Map((metadata.devices || []).map((d) => [d.id, d]))
    const entities = new Map((metadata.entities?.entities || []).map((e) => [e.ei, e]))
    const list = [...states.values()].map((s) => {
      const e = entities.get(s.id)
      const d = devices.get(e?.di)
      const a = areas.get(e?.ai || d?.area_id)
      return {
        ...s,
        room: a?.name || '未分区',
        floor: floors.get(a?.floor_id),
        device: d?.name_by_user || d?.name,
        platform: e?.pl,
      }
    })
    const services = Object.entries(metadata.services || {}).flatMap(([domain, items]) =>
      Object.keys(items).map((s) => domain + '.' + s),
    )
    return {
      status,
      ready,
      unavailable,
      areas: [...areas.values()].map((a) => a.name),
      floors: [...floors.values()],
      deviceCount: devices.size,
      list,
      services,
      events: eventsLog,
      presets: presets(),
    }
  }
  function disconnect() {
    clearTimeout(timeout)
    clearInterval(heartbeat)
    clearTimeout(debounce)
    clearTimeout(reload)
    ready = false
    states.clear()
    metadata = {}
    if (ws) {
      ws.onclose = null
      ws.onmessage = null
      ws.close()
      ws = null
    }
    waiting.clear()
  }
  function start(onChange) {
    if (!home.real || !stopped) return
    stopped = false
    const url = new URL('/api/websocket', env.HA_URL)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const reconnect = () => {
      disconnect()
      if (stopped) return
      status = '连接中断，稍后重试'
      retry = setTimeout(connect, backoff)
      retry.unref()
      backoff = Math.min(30000, backoff * 2)
    }
    const send = (kind, payload) => {
      const id = ++seq
      waiting.set(id, kind)
      ws.send(JSON.stringify({ id, ...payload }))
    }
    function load() {
      for (const [key, type] of Object.entries(requests)) send(key, { type })
    }
    function connect() {
      status = '正在连接'
      const socket = (ws = new WebSocket(url))
      timeout = setTimeout(reconnect, 12000)
      socket.onerror = () => {}
      socket.onclose = reconnect
      socket.onmessage = (ev) => {
        let msg
        try {
          msg = JSON.parse(ev.data)
        } catch {
          return
        }
        if (msg.type === 'auth_required') {
          socket.send(JSON.stringify({ type: 'auth', access_token: env.HA_TOKEN }))
          return
        }
        if (msg.type === 'auth_invalid') {
          disconnect()
          status = '令牌无效，请更新配置后重启'
          return
        }
        if (msg.type === 'auth_ok') {
          unavailable = []
          metadata = {}
          states.clear()
          for (const event_type of events) send(event_type, { type: 'subscribe_events', event_type })
          load()
          heartbeat = setInterval(() => {
            socket.send(JSON.stringify({ id: ++seq, type: 'ping' }))
            clearTimeout(timeout)
            timeout = setTimeout(reconnect, 12000)
          }, 30000)
          return
        }
        if (msg.type === 'pong') {
          clearTimeout(timeout)
          return
        }
        if (msg.type === 'result') {
          const key = waiting.get(msg.id)
          waiting.delete(msg.id)
          if (!key) return
          if (!msg.success) {
            if (!unavailable.includes(key)) unavailable.push(key)
            if (key === 'states') {
              status = '获取实体失败'
              clearTimeout(timeout)
              ready = false
            }
            return
          }
          if (key === 'states') {
            states.clear()
            for (const s of msg.result) states.set(s.entity_id, minimal(s))
            ready = true
            status = '实时连接'
            clearTimeout(timeout)
            backoff = 1000
          } else if (Object.hasOwn(requests, key)) metadata[key] = msg.result
        }
        if (msg.type !== 'event') return
        if (msg.event.event_type !== 'state_changed') {
          clearTimeout(reload)
          reload = setTimeout(load, 900)
          return
        }
        const { new_state: s, entity_id: id } = msg.event.data
        const previous = states.get(id)
        if (s) states.set(id, minimal(s))
        else states.delete(id)
        if (s?.state !== previous?.state) {
          eventsLog = [
            { name: states.get(id)?.name || id, value: s?.state || '已移除', time: Date.now() },
            ...eventsLog,
          ].slice(0, 30)
        }
        if (watches.has(id) && !debounce)
          debounce = setTimeout(() => {
            debounce = null
            onChange().catch(() => {})
          }, 350)
      }
    }
    connect()
  }
  async function run(key, source) {
    if (!home.write || (source !== '手动' && !home.state.profile.control)) throw Error('当前仅允许查询')
    const preset = presets().find((p) => p.key === key)
    if (!preset?.available) throw Error('HA 预设未授权、不可用或尚未连接')
    const domain = preset.id.split('.')[0]
    if (!presetDomains.includes(domain)) throw Error('不支持该预设类型')
    const automation = domain === 'automation'
    const action = automation ? 'trigger' : 'turn_on'
    await home.callPreset(domain, action, {
      entity_id: preset.id,
      ...(automation ? { skip_condition: false } : {}),
    })
    home.log(source, '已将预设请求发送给 HA · ' + preset.name)
    await home.refresh()
    return { scene: preset.name, submitted: true, results: [], failed: [] }
  }
  return {
    describe,
    run,
    presets,
    start,
    stop() {
      stopped = true
      clearTimeout(retry)
      disconnect()
    },
  }
}
