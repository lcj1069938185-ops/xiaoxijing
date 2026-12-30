// Optional local integration. The main project's config and data are deliberately not read.
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
export function demoEnv(port = 5180, token = 'studio-demo') {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('仿真端口无效')
  return {
    STUDIO_ORIGIN: 'http://127.0.0.1:' + port,
    HA_URL: 'http://127.0.0.1:' + port,
    HA_TOKEN: token,
    HA_WRITE: 'true',
    HA_ENTITIES: JSON.stringify({
      light: 'light.living',
      lamp: 'light.master_bed',
      curtain: 'cover.living',
      shade: 'cover.master',
      ac: 'climate.living',
      tv: 'media_player.living_tv',
      fan: 'fan.study',
    }),
    HA_SENSORS: JSON.stringify({
      temperature: 'sensor.living_temp',
      pm25: 'sensor.study_pm25',
      sleep: 'binary_sensor.master_sleep',
      lux: 'sensor.master_lux',
    }),
    HA_PRESETS: JSON.stringify(
      Object.fromEntries(['home', 'away', 'movie', 'sleep', 'morning'].map((id) => [id, 'scene.' + id])),
    ),
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envPath = resolve(root, '.env')
  if (existsSync(envPath)) process.loadEnvFile(envPath)
  const env = demoEnv(Number(process.env.PORT || 5180), process.env.STUDIO_TOKEN || 'studio-demo')
  const { buildApp } = await import('../../server/app.mjs')
  if (!existsSync(resolve(root, '../dist/index.html'))) throw Error('请先构建上级目录中的小栖网页')
  const state = await fetch(env.HA_URL + '/api/studio', {
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  }).then((r) => r.json())
  if (!state.devices?.some((d) => d.id === 'light.living')) throw Error('请先启动家庭仿真服务')
  process.chdir(resolve(root, '..'))
  const app = buildApp(env, resolve(root, '.data/agent'))
  const port = Number(process.env.AGENT_PORT || 5181)
  app.listen(port, '127.0.0.1', () => {
    app.locals.hub.start(app.locals.sync)
    console.log('小栖仿真实例 http://127.0.0.1:' + port)
  })
}
