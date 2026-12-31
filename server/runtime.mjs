import { createServer } from 'node:http'
import { createServer as secureServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createSimulator } from '../home-studio/server/simulator.mjs'
import { buildApp } from './app.mjs'
import { readPairing } from './pairing.mjs'

export function runtime(env, dir) {
  let active, timer, simulator
  const token = randomUUID()
  async function simulate() {
    if (!simulator) {
      simulator = createSimulator({ token })
      await new Promise((resolve, reject) =>
        simulator.once('error', reject).listen(0, '127.0.0.1', resolve),
      )
    }
    return { url: 'http://127.0.0.1:' + simulator.address().port, token }
  }
  function activate(mock) {
    const connection = mock
      ? {
          ...(preview ? {} : env),
          HA_URL: mock.url,
          HA_TOKEN: mock.token,
          pairedLight: mock.name,
          HA_ENTITIES: JSON.stringify({ [mock.slot]: mock.entity }),
          HA_WRITE: String(mock.write),
          HA_SENSORS: '',
          HA_PRESETS: '',
          STUDIO_ORIGIN: '',
        }
      : preview
        ? {}
        : readPairing(env, dir)
    if (!mock && simulator) {
      simulator.close()
      simulator = undefined
    }
    if (preview) {
      connection.PHONE_DEMO = 'true'
      connection.PHONE_PASSWORD = env.PHONE_PASSWORD
    }
    const next = buildApp(connection, mock || preview ? undefined : dir, {
      activate,
      simulate,
      simulated: !!mock,
      initialProfile: mock ? active?.locals.profile() : undefined,
    })
    active?.locals.retire()
    active = next
    next.locals.hub.start(next.locals.sync)
    if (next.locals.agent.monitor) {
      const watch = async () => {
        try {
          await next.locals.sync()
        } catch {
          console.warn('传感器读取失败')
        }
        if (active === next) timer = setTimeout(watch, 30000).unref()
      }
      void watch()
    }
    return next
  }
  const preview = env.PHONE_DEMO === 'true'
  if (preview && (env.HA_URL || env.HA_TOKEN || env.LLM_BASE_URL || env.STUDIO_ORIGIN))
    throw Error('手机演示只使用独立模拟家庭')
  const mobile = preview || !!env.PHONE_ORIGIN
  let tls
  if (mobile) {
    const origin = preview ? null : new URL(env.PHONE_ORIGIN)
    if (preview && !/^[!-~]{6,}$/.test(env.PHONE_PASSWORD || ''))
      throw Error('独立模拟演示需要至少 6 位访问密码')
    if (
      origin &&
      (origin.protocol !== 'https:' ||
        origin.origin !== env.PHONE_ORIGIN ||
        !/^[!-~]{16,}$/.test(env.PHONE_PASSWORD || ''))
    )
      throw Error('手机访问需要精确的 HTTPS 来源和至少 16 位随机英文数字密码')
    tls = { cert: readFileSync(env.TLS_CERT), key: readFileSync(env.TLS_KEY) }
  }
  activate()
  const handle = (req, res) => active(req, res)
  const server = mobile ? secureServer(tls, handle) : createServer(handle)
  server.on('close', () => {
    active.locals.hub.stop()
    simulator?.close()
    active = null
    clearTimeout(timer)
  })
  return server
}
