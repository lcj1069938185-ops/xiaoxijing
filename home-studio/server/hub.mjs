import { readFileSync, existsSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export const catalog = JSON.parse(readFileSync(new URL('../public/devices.json', import.meta.url), 'utf8'))
const devices = new Map(catalog.map((d) => [d.id, d]))
const initial = Object.fromEntries(catalog.map((d) => [d.id, d.value]))
const baseline = Object.fromEntries(catalog.filter((d) => d.readonly).map((d) => [d.id, d.value]))
const fields = {
  motion: 'motion',
  contact: 'door',
  smoke: 'smoke',
  gas: 'gas',
  leak: 'moisture',
  temperature: 'temperature',
  humidity: 'humidity',
  pm25: 'pm25',
  co2: 'carbon_dioxide',
  lux: 'illuminance',
  sleep: 'occupancy',
}
const sceneValues = {
  home: {
    'light.living': 82,
    'light.hall': 55,
    'light.garden': 65,
    'light.dining': 65,
    'cover.living': 80,
    'switch.living_ac': 1,
    'fan.living_fresh': 35,
    'binary_sensor.living_motion': 1,
    'camera.living': 0,
  },
  away: { 'camera.living': 1, 'camera.entry': 1, 'camera.lobby': 1, 'lock.entry': 1 },
  movie: {
    'light.living_strip': 18,
    'light.living_floor': 12,
    'media_player.living_tv': 1,
    'media_player.living_audio': 1,
    'binary_sensor.living_motion': 1,
    'switch.living_ac': 1,
  },
  sleep: {
    'light.master_floor': 7,
    'switch.master_ac': 1,
    'climate.master': 25,
    'binary_sensor.master_sleep': 1,
    'sensor.master_lux': 5,
    'lock.entry': 1,
  },
  morning: {
    'light.kitchen': 75,
    'light.dining': 70,
    'light.master': 32,
    'media_player.dining': 1,
    'sensor.master_lux': 640,
    'binary_sensor.dining_motion': 1,
    'fan.living_fresh': 50,
  },
}
export const scenes = Object.keys(sceneValues).map((id, i) => ({
  id,
  name: ['回家', '离家', '观影', '睡眠', '晨起'][i],
}))
const events = {
  air: { 'sensor.study_pm25': 86, 'fan.study': 0, 'binary_sensor.study_motion': 1 },
  cold: { 'sensor.living_temp': 16, 'switch.living_ac': 0, 'binary_sensor.living_motion': 1 },
  sun: { 'binary_sensor.master_sleep': 1, 'sensor.master_lux': 1250, 'cover.master': 100 },
  smoke: { 'binary_sensor.kitchen_smoke': 1 },
  leak: { 'binary_sensor.kitchen_leak': 1 },
  normal: {},
}
function scenePatch(id) {
  if (!Object.hasOwn(sceneValues, id)) throw Error('未找到场景')
  const patch = {}
  for (const d of catalog) {
    if (
      ['motion', 'sleep', 'light', 'speaker', 'tv', 'vacuum', 'fan'].includes(d.kind) ||
      d.id.endsWith('_ac')
    )
      patch[d.id] = 0
    if (d.kind === 'curtain') patch[d.id] = ['home', 'morning'].includes(id) ? 100 : 0
    if (d.kind === 'camera') patch[d.id] = d.id === 'camera.living' ? 0 : 1
    if (['appliance', 'water'].includes(d.kind)) patch[d.id] = initial[d.id]
  }
  return { ...patch, ...sceneValues[id] }
}
export const services = {
  light: ['turn_on', 'turn_off'],
  cover: ['open_cover', 'close_cover', 'set_cover_position'],
  switch: ['turn_on', 'turn_off'],
  media_player: ['turn_on', 'turn_off'],
  climate: ['turn_on', 'turn_off', 'set_temperature'],
  fan: ['turn_on', 'turn_off', 'set_percentage'],
  vacuum: ['start', 'return_to_base'],
  lock: ['lock', 'unlock'],
  camera: ['turn_on', 'turn_off'],
  scene: ['turn_on'],
}
function valid(d, value) {
  return (
    d &&
    Number.isFinite(value) &&
    value >= d.min &&
    value <= d.max &&
    Number.isInteger((value - d.min) / d.step)
  )
}
const powerId = (d) => d.id.replace('climate.', 'switch.') + '_ac'

export function createHome(file, notify = () => {}) {
  let state = { values: { ...initial }, activeScene: null, changed: {} }
  if (file && existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    for (const [id, value] of Object.entries(saved.values || {}))
      if (valid(devices.get(id), value)) state.values[id] = value
    if (scenes.some((s) => s.id === saved.activeScene)) state.activeScene = saved.activeScene
    state.changed = saved.changed || {}
  }
  const boot = new Date().toISOString()
  const ids = [...devices.keys(), ...scenes.map((s) => 'scene.' + s.id)]
  function entity(id, s = state) {
    const d = devices.get(id)
    const last_updated = s.changed[id] || boot
    const base = { entity_id: id, last_updated, last_changed: last_updated }
    if (!d) {
      const scene = scenes.find((p) => 'scene.' + p.id === id)
      if (!scene) return null
      return {
        ...base,
        state: s.changed[id] || 'unknown',
        attributes: { friendly_name: scene.name + '模式' },
      }
    }
    const value = s.values[id],
      attributes = { friendly_name: d.name }
    let text = value ? 'on' : 'off'
    if (d.id.startsWith('sensor.')) {
      text = String(value)
      attributes.unit_of_measurement = d.unit
    }
    if (fields[d.kind]) attributes.device_class = fields[d.kind]
    switch (d.kind) {
      case 'light':
        attributes.brightness = Math.round((value * 255) / 100)
        break
      case 'curtain':
        text = value ? 'open' : 'closed'
        attributes.current_position = value
        attributes.device_class = 'curtain'
        break
      case 'fan':
        attributes.percentage = value
        break
      case 'climate':
        text = s.values[powerId(d)] ? 'heat_cool' : 'off'
        attributes.temperature = value
        break
      case 'lock':
        text = value ? 'locked' : 'unlocked'
        break
      case 'camera':
        text = value ? 'streaming' : 'off'
        break
      case 'vacuum':
        text = value ? 'cleaning' : 'docked'
        break
    }
    return { ...base, state: text, attributes }
  }
  const snapshot = () => ({
    devices: catalog.map((d) => ({ ...d, value: state.values[d.id] })),
    scenes,
    activeScene: state.activeScene,
  })
  function commit(patch, scene = null, reset = false) {
    for (const [id, value] of Object.entries(patch))
      if (!valid(devices.get(id), value)) throw Error('未知设备、数值越界或步长不符')
    const next = {
      values: { ...state.values, ...patch },
      activeScene: scene,
      changed: reset ? {} : { ...state.changed },
    }
    const touched = new Set(Object.keys(patch).filter((id) => patch[id] !== state.values[id]))
    for (const d of catalog) if (d.kind === 'climate' && touched.has(powerId(d))) touched.add(d.id)
    if (scene) touched.add('scene.' + scene)
    if (reset) for (const s of scenes) touched.add('scene.' + s.id)
    const now = new Date().toISOString()
    for (const id of touched) if (!reset || !id.startsWith('scene.')) next.changed[id] = now
    if (file) {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file + '.tmp', JSON.stringify(next))
      renameSync(file + '.tmp', file)
    }
    const old = state
    state = next
    const changes = [...touched].map((id) => ({
      entity_id: id,
      old_state: entity(id, old),
      new_state: entity(id),
    }))
    notify(changes, snapshot)
    return changes.map((c) => c.new_state)
  }
  function act(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('请指定操作')
    if (body.reset === true) return commit(initial, null, true)
    if (typeof body.scene === 'string') return commit(scenePatch(body.scene), body.scene)
    if (typeof body.event === 'string') {
      if (!Object.hasOwn(events, body.event)) throw Error('未知模拟事件')
      return commit({ ...baseline, ...events[body.event] })
    }
    const d = devices.get(body.id)
    if (!d) throw Error('未找到设备')
    if (d.readonly !== (body.simulate === true)) throw Error('读数只能在模拟状态下注入')
    return commit({ [d.id]: body.value, ...(d.kind === 'climate' ? { [powerId(d)]: 1 } : {}) })
  }
  function call(domain, service, data) {
    if (!Object.hasOwn(services, domain) || !services[domain].includes(service)) throw Error('不支持该服务')
    const id = data?.entity_id
    if (typeof id !== 'string' || !id.startsWith(domain + '.')) throw Error('目标域不匹配')
    if (domain === 'scene') return act({ scene: id.slice(6) })
    const d = devices.get(id)
    if (!d || d.readonly) throw Error('设备不可控')
    if (d.kind === 'climate' && service !== 'set_temperature')
      return commit({ [powerId(d)]: Number(service === 'turn_on') })
    const value = {
      turn_off: 0,
      close_cover: 0,
      open_cover: 100,
      start: 1,
      return_to_base: 0,
      lock: 1,
      unlock: 0,
      set_percentage: data.percentage,
      set_cover_position: data.position,
      set_temperature: data.temperature,
      turn_on:
        (domain === 'light' ? data.brightness_pct : domain === 'fan' ? data.percentage : null) ??
        (state.values[id] || d.max),
    }[service]
    return act({ id, value })
  }
  return { snapshot, act, call, entity, all: () => ids.map((id) => entity(id)) }
}
