import { z } from 'zod'
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'

export const catalog = [
  ['light', '客厅主灯', '客厅', 'light', true, 80],
  ['ac', '智能空调', '客厅', 'climate', true, 24],
  ['curtain', '电动窗帘', '客厅', 'cover', false, 0],
  ['tv', '智能电视', '客厅', 'media_player', false],
  ['lamp', '床头灯', '卧室', 'light', true, 40],
  ['fan', '空气净化器', '书房', 'fan', true, 2],
  ['shade', '卧室窗帘', '卧室', 'cover', true, 100],
].map(([id, name, room, domain, on, value]) => ({ id, name, room, domain, on, value }))
export const ids = catalog.map((d) => d.id)
const limits = {
  light: [1, 100],
  ac: [16, 30],
  curtain: [0, 100],
  shade: [0, 100],
  lamp: [1, 100],
  fan: [1, 3],
}
export const sceneNames = {
  home: '回家模式',
  away: '离家模式',
  movie: '观影模式',
  sleep: '睡眠模式',
}
export const defaults = {
  nickname: '',
  persona: '语气温和，回答简洁，优先说明设备的实际状态。',
  temperature: 24,
  brightness: 80,
  history: true,
  control: true,
}
export const profile = z
  .object({
    nickname: z.string().trim().max(16),
    persona: z.string().trim().max(500),
    temperature: z.number().int().min(16).max(30),
    brightness: z.number().int().min(1).max(100),
    history: z.boolean(),
    control: z.boolean(),
  })
  .strict()
export function scenes(p) {
  return {
    home: { light: p.brightness, ac: p.temperature, curtain: 100, fan: 2 },
    away: { light: false, ac: false, tv: false, lamp: false, fan: false, curtain: 0 },
    movie: { light: 15, tv: true, curtain: 0 },
    sleep: { light: false, tv: false, curtain: 0, lamp: false, ac: p.temperature },
  }
}
export function detail(d) {
  if (d.offline) return '不可用'
  if (!d.on) return '已关闭'
  if (d.value == null) return '已开启'
  switch (d.domain) {
    case 'light':
      return '亮度 ' + d.value + '%'
    case 'cover':
      return '开合 ' + d.value + '%'
    case 'climate':
      return '设定 ' + d.value + '°C'
    case 'fan':
      return d.value + ' 档'
    default:
      return '已开启'
  }
}
export function update(d, { on, value }) {
  if (!d || d.offline) throw Error('设备不可用')
  if (value === undefined && on === undefined) throw Error('请指定开关或数值')
  const bounds = limits[d.id]
  if (
    value !== undefined &&
    (!bounds || !Number.isInteger(value) || value < bounds[0] || value > bounds[1])
  ) {
    throw Error(bounds ? '可调范围为 ' + bounds.join(' 到 ') : '此设备仅支持开关')
  }
  if (on === false && value !== undefined) throw Error('关闭时不能同时设置数值')
  const next = { ...d, on: on ?? true, value: value ?? d.value }
  if (d.domain === 'cover') {
    next.value = value ?? (on ? 100 : 0)
    next.on = next.value > 0
  }
  return next
}
export function storage(dir) {
  const file = dir + '/' + 'home.json'
  if (dir && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  return { devices: catalog.map((d) => ({ ...d })), profile: { ...defaults }, logs: [] }
}
export function save(dir, state) {
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  const file = dir + '/home.json'
  writeFileSync(file + '.tmp', JSON.stringify(state, null, 2))
  renameSync(file + '.tmp', file)
}
export function makeHome(env, dir, empty = false) {
  const state = storage(dir)
  for (const d of catalog)
    if (!state.devices.some((old) => old.id === d.id)) state.devices.push({ ...d })
  const real = !!(env.HA_URL || env.HA_TOKEN || env.HA_ENTITIES || env.HA_SENSORS || env.HA_PRESETS)
  if (real && !(env.HA_URL && env.HA_TOKEN)) throw Error('请完整设置 HA_URL 和 HA_TOKEN')
  const mapping = JSON.parse(env.HA_ENTITIES || '{}')
  const binding = env.pairedLight
    ? JSON.stringify([env.HA_URL, mapping.light || mapping.lamp])
    : null
  const allowed = catalog
    .filter((d) => !real || Object.hasOwn(mapping, d.id))
    .map((d) => {
      if (!env.pairedLight || d.domain !== 'light') return d
      const room = env.pairedLight.match(
        /客厅|卧室|书房|主卧|次卧|餐厅|阳台|厨房|走廊|玄关|浴室|北卧/,
      )?.[0]
      const confirmed =
        state.lampPlacement?.binding === binding ? state.lampPlacement.room : undefined
      return { ...d, paired: true, name: env.pairedLight, room: confirmed || room || '未分区' }
    })
  if (
    Object.keys(mapping).some((k) => !ids.includes(k)) ||
    allowed.some((d) => !new RegExp('^' + d.domain + '\\.[a-z0-9_]+$').test(mapping[d.id]) && real)
  )
    throw Error('HA 实体映射类型不匹配')
  const write = real ? env.HA_WRITE === 'true' : !empty
  let current = real
    ? allowed.map((d) => ({ ...d, offline: true, on: false, value: null }))
    : empty
      ? []
      : state.devices
  const log = (source, text) => {
    state.logs = [{ source, text, time: Date.now() }, ...state.logs].slice(0, 100)
    save(dir, state)
  }
  async function request(path, body) {
    const response = await fetch(env.HA_URL.replace(/\/$/, '') + '/api/' + path, {
      headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' },
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
    }).catch(() => {
      throw Error('无法连接 Home Assistant')
    })
    if (!response.ok) throw Error('Home Assistant 返回 ' + response.status)
    return response.json()
  }
  async function read(d) {
    try {
      const { state: s, attributes: a } = await request('states/' + mapping[d.id])
      if (!s || ['unavailable', 'unknown'].includes(s)) throw Error()
      const value = {
        light: Math.round((a.brightness * 100) / 255),
        climate: a.temperature,
        cover: a.current_position,
        fan: Math.max(1, Math.round((a.percentage * 3) / 100)),
      }[d.domain]
      return {
        ...d,
        on: !['off', 'closed', 'closing', 'standby'].includes(s),
        moving: ['opening', 'closing'].includes(s),
        value: Number.isFinite(value) ? value : null,
      }
    } catch {
      return { ...d, offline: true, on: false, value: null }
    }
  }
  async function refresh() {
    if (real) current = await Promise.all(allowed.map(read))
    return current
  }
  const listeners = new Set()
  async function set(input, source) {
    if (!write) throw Error('Home Assistant 处于只读模式')
    const i = current.findIndex((d) => d.id === input.id)
    const next = update(current[i], input)
    if (real) {
      const { id, domain, on } = next
      const data = { entity_id: mapping[id] }
      let service = on ? 'turn_on' : 'turn_off'
      if (domain === 'cover') {
        service = on ? 'open_cover' : 'close_cover'
        if (input.value !== undefined) {
          service = 'set_cover_position'
          data.position = input.value
        }
      }
      if (input.value !== undefined) {
        if (domain === 'light') data.brightness_pct = input.value
        if (domain === 'fan') data.percentage = Math.round((input.value * 100) / 3)
        if (domain === 'climate') {
          if (!current[i].on) await request('services/climate/turn_on', data)
          service = 'set_temperature'
          data.temperature = input.value
        }
      }
      await request('services/' + domain + '/' + service, data)
      current[i] = await read(next)
    } else current[i] = next
    const result = current[i]
    for (const listener of listeners) listener(input, source, result)
    const text = result.name + ' · ' + detail(result)
    log(source, (real ? '已发送，回读 ' : '') + text)
    return result
  }
  async function run(scene, source) {
    const results = [],
      failed = []
    for (const [id, v] of Object.entries(scenes(state.profile)[scene])) {
      if (source !== '手动' && !state.profile.control)
        throw Error('AI 控制权限已关闭，已停止后续动作')
      if (!current.some((d) => d.id === id)) continue
      try {
        results.push(
          await set(
            { id, ...(typeof v === 'boolean' ? { on: v } : { value: v }) },
            source + ' · ' + sceneNames[scene],
          ),
        )
      } catch (e) {
        failed.push(current.find((d) => d.id === id).name + '：' + e.message)
      }
    }
    if (!results.length) throw Error(failed[0] || '该场景没有可用设备')
    return { scene: sceneNames[scene], results, failed }
  }
  return {
    state,
    onSet(fn) {
      listeners.add(fn)
    },
    persist() {
      save(dir, state)
    },
    readSensor: async (id) => request('states/' + id),
    callPreset: (domain, action, input) => request('services/' + domain + '/' + action, input),
    real,
    empty: empty && !real,
    write,
    refresh,
    set,
    run,
    log,
    get devices() {
      return current
    },
    get environment() {
      const sensors = state.demoSensors
      return real || empty
        ? null
        : {
            temperature: sensors?.temperature ?? 24,
            humidity: 48,
            air: sensors?.pm25 > 35 ? '偏高' : '优',
          }
    },
    placeLamp(room) {
      if (!binding || allowed.length !== 1 || !allowed[0].paired) throw Error('请先接入一盏灯')
      state.lampPlacement = { binding, room }
      save(dir, state)
      allowed[0].room = room
      current[0].room = room
    },
    configure(p) {
      state.profile = profile.parse(p)
      log('系统', '已更新 AI 上下文')
    },
  }
}
