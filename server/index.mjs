import { buildApp } from './app.mjs'
import { existsSync } from 'node:fs'
if (existsSync('.env')) process.loadEnvFile('.env')
const port = Number(process.env.PORT || 5173)
const app = buildApp(process.env, '.data')
const agent = app.locals.agent
app.locals.hub.start(app.locals.sync)
if (agent.monitor) {
  const watch = async () => {
    try {
      await app.locals.sync()
    } catch {
      console.warn('传感器读取失败')
    } finally {
      setTimeout(watch, 30000).unref()
    }
  }
  void watch()
}
app.listen(port, '127.0.0.1', () => console.log('栖境 http://127.0.0.1:' + port))
