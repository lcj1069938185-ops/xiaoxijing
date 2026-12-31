import { z } from 'zod'
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const credentials = z.object({
  url: z.string().url().max(512),
  token: z
    .string()
    .trim()
    .min(1)
    .max(4096)
    .regex(/^[!-~]+$/),
})
const choice = z
  .object({
    ticket: z.string().uuid(),
    entity: z.string(),
    slot: z.enum(['light', 'lamp']).optional(),
    write: z.boolean(),
  })
  .strict()

export function readPairing(env, dir) {
  const path = join(dir, 'connection.json')
  if (env.HA_URL || env.HA_TOKEN || !existsSync(path)) return env
  const { url, token, entity, slot, write, name } = JSON.parse(readFileSync(path, 'utf8'))
  return {
    ...env,
    HA_URL: url,
    HA_TOKEN: token,
    pairedLight: name,
    HA_ENTITIES: JSON.stringify({ [slot]: entity }),
    HA_WRITE: write && env.HA_WRITE !== 'false' ? 'true' : 'false',
  }
}

export function installPairing(app, dir, { activate, simulate }, allowWrite) {
  let pending
  app.post('/api/connect/discover', async (req, res) => {
    const simulated = req.body?.simulate === true
    if (!simulated && !dir) throw Error('此演示只支持模拟设备。')
    const { url, token } = simulated ? await simulate() : credentials.strict().parse(req.body)
    const address = new URL(url)
    if (
      !['https:', 'http:'].includes(address.protocol) ||
      address.username ||
      address.password ||
      address.pathname !== '/' ||
      address.search ||
      address.hash
    )
      throw Error('请只填写 Home Assistant 首页地址，例如 http://homeassistant.local:8123')
    const result = await fetch(address.origin + '/api/states', {
      headers: { Authorization: 'Bearer ' + token },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    }).catch(() => {
      throw Error('我连不上 Home Assistant，请检查地址和网络。')
    })
    if (!result.ok)
      throw Error(
        result.status === 401 ? '令牌无效，请重新生成。' : '我没有读到设备列表，请检查授权。',
      )
    const states = await result.json()
    if (!Array.isArray(states)) throw Error('这个地址没有返回 Home Assistant 设备。')
    const lights = states
      .filter((s) => /^light\.[a-z0-9_]+$/.test(s.entity_id) && ['on', 'off'].includes(s.state))
      .map((s) => ({
        id: s.entity_id,
        name:
          String(s.attributes?.friendly_name || s.entity_id)
            .trim()
            .slice(0, 60) || s.entity_id,
        on: s.state === 'on',
      }))
    if (!lights.length)
      throw Error(
        '连上了，但没有在线的灯。请先在 Home Assistant 中接入一盏灯，确认可以开关后再试。',
      )
    const ticket = randomUUID()
    pending = {
      simulated,
      ticket,
      url: address.origin,
      token,
      lights,
      expires: Date.now() + 300000,
    }
    setTimeout(() => {
      if (pending?.ticket === ticket) pending = undefined
    }, 300000).unref()
    res
      .set('Cache-Control', 'no-store')
      .json({ ticket, lights, allowWrite: simulated || allowWrite, simulated })
  })
  app.post('/api/connect/confirm', async (req, res) => {
    const { ticket, entity, write, slot: legacySlot } = choice.parse(req.body)
    if (
      !pending ||
      pending.ticket !== ticket ||
      Date.now() >= pending.expires ||
      !pending.lights.some((light) => light.id === entity)
    )
      throw Error('选择已过期，请重新查找灯。')
    if (write && !pending.simulated && !allowWrite) throw Error('部署时已指定只读。')
    const { url, token, simulated } = pending
    const name = pending.lights.find((light) => light.id === entity).name
    const slot = legacySlot ?? (/床头/.test(name) ? 'lamp' : 'light')
    pending = null
    if (simulated) {
      return res.json(await activate({ url, token, entity, slot, write, name }).locals.connected())
    }
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'connection.json')
    if (existsSync(path)) throw Error('已经绑定，请刷新页面。')
    const tmp = path + '.' + randomUUID()
    writeFileSync(tmp, JSON.stringify({ url, token, entity, slot, write, name }), {
      mode: 0o600,
      flag: 'wx',
    })
    renameSync(tmp, path)
    res.json(await activate().locals.connected())
  })
}
