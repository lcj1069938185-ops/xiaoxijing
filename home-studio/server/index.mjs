import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { registerVision } from './vision.mjs'
import { registerWorkflows } from './workflows.mjs'
import { registerSpace } from './space.mjs'
import { createSimulator } from './simulator.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
export function createStudio({ file, token = 'studio-demo', env = process.env } = {}) {
  return createSimulator({
    file,
    token,
    configure: {
      before(app) {
        registerVision(app, env)
        registerWorkflows(app, env)
        registerSpace(app, file ? resolve(dirname(file), 'space.json') : null)
      },
      routes(app, home, streams) {
        app.get('/api/studio', (_, res) => res.json(home.snapshot()))
        app.post('/api/studio', (req, res) => {
          home.act(req.body)
          res.json(home.snapshot())
        })
        app.get('/api/studio/events', (req, res) => {
          res
            .set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
            .flushHeaders()
          streams.add(res)
          res.write('data: ' + JSON.stringify(home.snapshot()) + '\n\n')
          res.on('close', () => streams.delete(res))
        })
      },
      assets(app) {
        app.use(express.static(resolve(root, 'dist')))
      },
    },
  })
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envPath = resolve(root, '.env')
  if (existsSync(envPath)) process.loadEnvFile(envPath)
  const port = Number(process.env.PORT || 5180)
  createStudio({
    file: resolve(root, '.data/state.json'),
    token: process.env.STUDIO_TOKEN || 'studio-demo',
  }).listen(port, '127.0.0.1', () => console.log('家庭仿真 http://127.0.0.1:' + port))
}
