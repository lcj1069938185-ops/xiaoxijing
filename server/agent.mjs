import { randomUUID } from 'node:crypto'
import { z } from 'zod'

const quiet = { temperature: 24, pm25: 12, sleep: false, lux: 120 }
const sensorId = z.string().regex(/^sensor\.[a-z0-9_]+$/)
const mappingSchema = z
  .object({
    temperature: sensorId.optional(),
    pm25: sensorId.optional(),
    lux: sensorId.optional(),
    sleep: z
      .string()
      .regex(/^binary_sensor\.[a-z0-9_]+$/)
      .optional(),
  })
  .strict()
const demo = z.enum(['air', 'cold', 'sun', 'normal'])
const decision = z.object({ id: z.string(), choice: z.enum(['yes', 'no', 'always']) }).strict()
const actions = {
  air: { device: 'fan', label: '书房净化', verb: '开启净化器' },
  cold: { device: 'ac', label: '客厅调温', verb: '打开空调' },
  sun: { device: 'shade', label: '睡眠遮光', verb: '合上窗帘' },
  learn: { label: '温度偏好', verb: '记住温度' },
}
export function createAgent(home, env) {
  const { state, real } = home
  const mapping = mappingSchema.parse(JSON.parse(env.HA_SENSORS || '{}'))
  const key = real ? 'liveAgent' : 'demoAgent'
  const memory = (state[key] ??= { autoShade: false, feedback: {}, temps: [], muted: {} })
  if (real) {
    const binding = JSON.stringify([
      env.HA_URL,
      JSON.parse(env.HA_ENTITIES || '{}').shade,
      mapping.sleep,
      mapping.lux,
    ])
    if (memory.binding !== binding) {
      memory.autoShade = false
      memory.binding = binding
      memory.muted = {}
      home.persist()
    }
  }
  if (!real && !home.empty) home.sensors = state.demoSensors ??= { ...quiet }
  else home.sensors = {}
  let pending = null,
    last = null
  let processing = Promise.resolve()
  const queue = (fn) => {
    const result = processing.then(fn)
    processing = result.catch(() => {})
    return result
  }
  const enabled = () => home.write && state.profile.control
  const getDevice = (id) => home.devices.find((d) => d.id === id && !d.offline)
  const record = (message, source = '小栖') => {
    last = { message, at: Date.now() }
    home.log(source, message)
  }
  home.onSet((input, source, result) => {
    if (
      input.id === 'ac' &&
      input.value &&
      result.on &&
      result.value === input.value &&
      ['手动', 'AI 管家', 'MCP'].includes(source)
    ) {
      memory.temps = [...memory.temps, input.value].slice(-3)
    }
  })
  function candidate() {
    const { temperature, pm25, sleep, lux } = home.sensors
    const pref = state.profile.temperature
    const valid = (kind) => !memory.muted[kind] && getDevice(actions[kind].device)
    if (sleep) {
      if (lux >= 800 && valid('sun')?.on)
        return {
          kind: 'sun',
          message: '检测到你还在睡觉，卧室照度已达 ' + lux + ' lx。要我合上卧室窗帘吗？',
          command: { id: 'shade', on: false },
        }
      return null
    }
    if (pm25 > 35 && valid('air') && !getDevice('fan').on)
      return {
        kind: 'air',
        message: '书房的 PM2.5 升到了 ' + pm25 + ' μg/m³。要我把净化器打开吗？',
        command: { id: 'fan', value: 2 },
      }
    if (
      Number.isFinite(temperature) &&
      temperature < Math.min(pref - 2, 20) &&
      valid('cold') &&
      !getDevice('ac').on
    )
      return {
        kind: 'cold',
        message: '客厅现在只有 ' + temperature + '°C。要我打开空调，调到你喜欢的 ' + pref + '°C 吗？',
        command: { id: 'ac', value: pref },
      }
    if (
      memory.temps.length === 3 &&
      memory.temps.every((n) => n === memory.temps[0]) &&
      memory.temps[0] !== pref
    )
      return {
        kind: 'learn',
        value: memory.temps[0],
        message: '最近三次你都把空调调到了 ' + memory.temps[0] + '°C。要记为你的偏好温度吗？',
      }
    return null
  }
  function snapshot() {
    return { sensors: home.sensors, memory, pending, last }
  }
  async function execute(proposal, choice) {
    const { kind, command, value } = proposal
    if (!enabled()) throw Error('当前仅允许查询')
    if (choice === 'always' && kind !== 'sun') throw Error('该动作需要逐次确认')
    let message
    if (choice === 'no') {
      if (kind !== 'learn') memory.muted[kind] = true
      message =
        '好，这次先不改。' +
        (kind === 'learn' ? '我会保留原来的温度。' : '这次情况持续期间，我不会再提醒。')
    } else if (kind === 'learn') {
      home.configure({ ...state.profile, temperature: value })
      message = '记住了，你喜欢的空调温度是 ' + value + '°C。'
    } else {
      const d = await home.set(command, '主动服务')
      if (
        d.offline ||
        d.moving ||
        d.on !== (command.on ?? true) ||
        (command.value !== undefined && d.value !== command.value)
      ) {
        pending = null
        record('指令已发送，设备还没有确认结果。请查看设备状态。')
        memory.muted[kind] = true
        home.persist()
        return
      }
      if (choice === 'always' && enabled()) memory.autoShade = true
      memory.muted[kind] = true
      message =
        kind === 'sun'
          ? '卧室窗帘已合上，安心休息吧。'
          : kind === 'air'
            ? '书房净化器已开到 2 档。'
            : '空调已设到 ' + command.value + '°C。'
      if (choice === 'always') message += '以后睡眠中遇到强光，我会自动遮光。'
    }
    if (kind === 'learn') memory.temps = []
    if (choice !== 'auto') {
      const counts = (memory.feedback[kind] ??= { yes: 0, no: 0 })
      counts[choice === 'no' ? 'no' : 'yes']++
    }
    pending = null
    record(message)
  }
  async function evaluate(allowAuto = true) {
    const s = home.sensors
    if (s.pm25 <= 30) delete memory.muted.air
    if (s.temperature >= 20) delete memory.muted.cold
    if (s.sleep === false || s.lux < 600) delete memory.muted.sun
    const next = enabled() ? candidate() : null
    if (!next) {
      pending = null
      return
    }
    if (next.kind === 'sun' && memory.autoShade && allowAuto) {
      // Consume the episode even on an ambiguous response. Never retry a blind write.
      memory.muted.sun = true
      home.persist()
      try {
        await execute(next, 'auto')
      } catch {
        pending = null
        record('卧室遮光未完成，请检查设备连接。')
      }
      return
    }
    if (pending?.message !== next.message)
      pending = { ...next, id: randomUUID(), verb: actions[next.kind].verb }
  }
  async function readSensors() {
    if (!real) return
    const values = {}
    await Promise.all(
      Object.entries(mapping).map(async ([name, id]) => {
        try {
          const r = await home.readSensor(id)
          if (name === 'sleep') {
            if (['on', 'off'].includes(r.state)) values.sleep = r.state === 'on'
            return
          }
          const unit = r.attributes?.unit_of_measurement
          if (
            !{ temperature: ['°C'], lux: ['lx'], pm25: ['µg/m³', 'μg/m³', 'ug/m3'] }[name].includes(unit)
          )
            return
          if (String(r.state).trim() && Number.isFinite(Number(r.state))) values[name] = Number(r.state)
        } catch {
          /* missing values cannot trigger actions */
        }
      }),
    )
    home.sensors = values
  }
  const poll = () =>
    queue(async () => {
      await Promise.all([home.refresh(), readSensors()])
      await evaluate()
    })
  const simulate = (kind) =>
    queue(async () => {
      if (real || home.empty) throw Error('请先接入模拟家庭')
      demo.parse(kind)
      const fixture = {
        air: ['fan', false, { pm25: 86 }],
        cold: ['ac', false, { temperature: 16 }],
        sun: ['shade', true, { sleep: true, lux: 1250 }],
      }[kind]
      pending = last = null
      state.demoSensors = home.sensors = { ...quiet, ...fixture?.[2] }
      memory.muted = {}
      if (fixture) {
        const d = getDevice(fixture[0])
        d.on = fixture[1]
        if (kind === 'sun') d.value = 100
      }
      home.log(
        '情境模拟',
        fixture ? actions[kind].label + ' · 已载入模拟读数与设备初始状态' : '已恢复日常读数',
      )
      await evaluate()
    })
  const respond = (input) =>
    queue(async () => {
      const { id, choice } = decision.parse(input)
      if (real) await Promise.all([home.refresh(), readSensors()])
      await evaluate(false)
      if (!pending || pending.id !== id) throw Error('情况已变化，请重新确认')
      await execute(pending, choice)
      return last.message
    })
  function forget() {
    Object.assign(memory, { autoShade: false, feedback: {}, temps: [], muted: {} })
    pending = null
    record('已清除学习记录和遮光授权，手动设置的偏好保持不变。')
  }
  async function converse(text, id) {
    const t = text.trim().replace(/[。！!？?]+$/, '')
    if (id && /^(好|好的|可以|是|行|打开吧|确认|同意|不用|不需要|算了|先不了|拒绝)$/.test(t))
      return respond({ id, choice: /不|拒绝|算了/.test(t) ? 'no' : 'yes' })
    if (/^(家里怎么样|家里现在怎么样|家里有什么变化|家里情况)$/.test(t)) {
      const s = home.sensors
      const facts = [
        s.temperature != null ? '客厅 ' + s.temperature + '°C' : '',
        s.pm25 != null ? '书房 PM2.5 为 ' + s.pm25 + ' μg/m³' : '',
        s.sleep ? '卧室处于睡眠状态' : '',
      ].filter(Boolean)
      return (
        [...facts, home.devices.filter((d) => d.on && !d.offline).length + ' 台设备正在运行'].join(
          '，',
        ) +
        '。' +
        (pending?.message ?? '')
      )
    }
    if (/^(你记住了什么|你了解我吗|你记得什么)$/.test(t))
      return (
        '你喜欢回家时空调设到 ' +
        state.profile.temperature +
        '°C，主灯亮度 ' +
        state.profile.brightness +
        '%。' +
        (memory.autoShade ? '睡眠中光线太亮时，我会自动合上卧室窗帘。' : '睡眠遮光需要你确认。')
      )
    const match = t.match(
      /^记住(?:我)?(?:喜欢|的)?(?:空调|温度|空调温度)?(?:是|设为|调到)?\s*(\d{2})\s*(?:度|°C)?$/,
    )
    if (match) {
      if (!enabled()) throw Error('当前仅允许查询')
      const n = Number(match[1])
      home.configure({ ...state.profile, temperature: n })
      memory.temps = []
      home.persist()
      return '记住了，你喜欢的空调温度是 ' + n + '°C。'
    }
  }
  return {
    snapshot,
    poll,
    simulate,
    respond,
    forget,
    converse,
    reconcile: () => queue(() => evaluate(false)),
    monitor: real && Object.keys(mapping).length > 0,
  }
}
