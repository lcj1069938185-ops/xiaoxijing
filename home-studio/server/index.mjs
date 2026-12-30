import express from 'express'
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { WebSocketServer } from 'ws'
import { registerVision } from './vision.mjs'
import { registerWorkflows } from './workflows.mjs'
import { registerSpace } from './space.mjs'
import { catalog, createHome, services } from './hub.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const areas = [...new Set(catalog.map((d) => d.room))].map((name, i) => ({
  name,
  area_id: 'room_' + i,
  floor_id: 'apartment',
}))
const area = (d) => areas.find((a) => a.name === d.room).area_id
const serviceList = Object.fromEntries(
  Object.entries(services).map(([domain, items]) => [
    domain,
    Object.fromEntries(items.map((item) => [item, { name: item, fields: {} }])),
  ]),
)
const registry = {
  'config/floor_registry/list': [{ floor_id: 'apartment', name: '住宅层', level: 1 }],
  'config/area_registry/list': areas,
  'config/device_registry/list': catalog.map((d) => ({
    id: 'sim_' + d.id,
    area_id: area(d),
    name: d.name,
    manufacturer: '栖境仿真',
  })),
  'config/entity_registry/list_for_display': {
    entities: catalog.map((d) => ({ ei: d.id, di: 'sim_' + d.id, ai: area(d), pl: 'studio' })),
  },
  'config/entity_registry/list': catalog.map((d) => ({
    entity_id: d.id,
    device_id: 'sim_' + d.id,
    area_id: area(d),
    platform: 'studio',
  })),
  get_services: serviceList,
}
function local(req) {
  const { host, origin } = req.headers
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) && (!origin || origin === 'http://' + host)
}
const version = '2026.1.0-studio'
export function createStudio({ file, token = 'studio-demo', env = process.env } = {}) {
  const app = express()
  const server = createServer(app)
  const ws = new WebSocketServer({
    server,
    path: '/api/websocket',
    verifyClient: ({ req }) => local(req),
    maxPayload: 32768,
  })
  const streams = new Set()
  const home = createHome(file, (changes, snapshot) => {
    if (streams.size) {
      const message = 'data: ' + JSON.stringify(snapshot()) + '\n\n'
      for (const s of streams) s.write(message)
    }
    for (const socket of ws.clients)
      if (socket.readyState === 1 && socket.subscriptions) {
        for (const [id, kind] of socket.subscriptions) {
          if (kind && kind !== 'state_changed') continue
          for (const data of changes)
            socket.send(
              JSON.stringify({
                id,
                type: 'event',
                event: {
                  event_type: 'state_changed',
                  time_fired: new Date().toISOString(),
                  origin: 'LOCAL',
                  data,
                },
              }),
            )
        }
      }
  })
  ws.on('connection', (socket) => {
    socket.on('error', () => socket.terminate())
    const send = (data) => socket.send(JSON.stringify(data))
    send({ type: 'auth_required', ha_version: version })
    socket.on('message', (raw) => {
      let msg
      try {
        msg = JSON.parse(raw)
      } catch {
        socket.close(1003)
        return
      }
      if (!socket.subscriptions) {
        if (msg?.type !== 'auth' || msg.access_token !== token) {
          send({ type: 'auth_invalid', message: '错误的仿真令牌' })
          socket.close(1008)
          return
        }
        socket.subscriptions = new Map()
        send({ type: 'auth_ok', ha_version: version })
        return
      }
      const { id, type } = msg || {}
      if (!Number.isSafeInteger(id) || id < 1) {
        socket.close(1003)
        return
      }
      if (type === 'ping') return send({ type: 'pong', id })
      try {
        let result = null
        if (type === 'get_states') result = home.all()
        else if (type === 'subscribe_events') socket.subscriptions.set(id, msg.event_type)
        else if (type === 'unsubscribe_events') socket.subscriptions.delete(msg.subscription)
        else if (type === 'call_service') {
          home.call(msg.domain, msg.service, { ...msg.service_data, ...msg.target })
          result = { response: null }
        } else if (Object.hasOwn(registry, type)) result = registry[type]
        else throw Error('未实现该协议操作')
        send({ id, type: 'result', success: true, result })
      } catch (e) {
        send({
          id,
          type: 'result',
          success: false,
          error: { code: 'invalid_request', message: e.message },
        })
      }
    })
  })
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    if (!local(req)) return res.sendStatus(403)
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store')
    if (req.method === 'POST' && !req.is('application/json')) return res.sendStatus(415)
    next()
  })
  registerVision(app, env)
  registerWorkflows(app, env)
  registerSpace(app, file ? resolve(dirname(file), 'space.json') : null)
  app.use(express.json({ limit: '24kb' }))
  app.get('/api/studio', (_, res) => res.json(home.snapshot()))
  app.post('/api/studio', (req, res) => {
    home.act(req.body)
    res.json(home.snapshot())
  })
  app.get('/api/studio/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }).flushHeaders()
    streams.add(res)
    res.write('data: ' + JSON.stringify(home.snapshot()) + '\n\n')
    res.on('close', () => streams.delete(res))
  })
  app.use('/api', (req, res, next) =>
    req.headers.authorization === 'Bearer ' + token ? next() : res.sendStatus(401),
  )
  app.get('/api/', (_, res) => res.json({ message: 'Home Studio simulator' }))
  app.get('/api/states', (_, res) => res.json(home.all()))
  app.get('/api/states/:entity', (req, res) => {
    const result = home.entity(req.params.entity)
    if (!result) return res.status(404).json({ message: 'Entity not found' })
    res.json(result)
  })
  app.get('/api/services', (_, res) =>
    res.json(Object.entries(serviceList).map(([domain, services]) => ({ domain, services }))),
  )
  app.post('/api/services/:domain/:service', (req, res) =>
    res.json(home.call(req.params.domain, req.params.service, req.body)),
  )
  app.use(express.static(resolve(root, 'dist')))
  app.use((error, req, res, _next) => {
    if (error.code || error instanceof SyntaxError)
      return res.status(400).json({ error: '请求未完成，请检查参数和数据目录' })
    res.status(400).json({ error: error.message })
  })
  return server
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
