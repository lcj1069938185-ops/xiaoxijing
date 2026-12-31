import express from 'express'
import { z } from 'zod'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { makeHome, ids, sceneNames, scenes } from './home.mjs'
import { gateway } from './mcp.mjs'
import { chat, modelConfig } from './chat.mjs'
import { createAgent } from './agent.mjs'
import { createHub } from './ha.mjs'
import { installPairing } from './pairing.mjs'
import { phoneAccess } from './access.mjs'
import { speechRoutes } from './speech.mjs'
import { introduction } from './welcome.mjs'

const command = z
  .object({ id: z.enum(ids), on: z.boolean().optional(), value: z.number().int().optional() })
  .strict()
const conversation = z.object({
  proposalId: z.string().optional(),
  text: z.string().trim().min(1).max(500),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) }))
    .max(8)
    .default([]),
})
export function buildApp(env = {}, dir, pairing) {
  const app = express()
  const home = makeHome(env, dir, !!pairing)
  if (pairing?.initialProfile) home.state.profile = { ...pairing.initialProfile }
  app.locals.profile = () => home.state.profile
  const studio = /^http:\/\/127\.0\.0\.1:\d+$/.test(env.STUDIO_ORIGIN || '')
    ? env.STUDIO_ORIGIN
    : null
  if (studio)
    home.spatial = async () => {
      const data = await fetch(studio + '/api/space', {
        redirect: 'error',
        signal: AbortSignal.timeout(2500),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
      if (!data) return null
      return {
        name: data.name,
        unit: 'm',
        origin: 'top-left',
        rooms: data.rooms,
        structure: data.structure,
        openings: data.openings,
        items: data.items.map(({ name, kind, x, z, w, d, h, room, entityId, angle }) => ({
          name,
          kind,
          x,
          z,
          w,
          d,
          h,
          room,
          entityId,
          angle,
        })),
      }
    }
  const hub = createHub(env, home)
  app.locals.hub = home.hub = hub
  if (home.real) home.run = hub.run
  const model = modelConfig(env)
  const agent = createAgent(home, env)
  app.locals.agent = agent
  app.use((req, res, next) => {
    const origin = req.get('Origin')
    if (env.PHONE_ORIGIN || env.PHONE_DEMO === 'true') {
      if (!phoneAccess(env, req, res)) return
    } else if (
      !['localhost', '127.0.0.1', '[::1]'].includes(req.hostname) ||
      (origin && origin !== 'http://' + req.get('Host'))
    )
      return res.sendStatus(403)
    if (
      req.method === 'POST' &&
      !req.is('application/json') &&
      !(req.path === '/api/transcribe' && req.is('audio/*'))
    )
      return res.sendStatus(415)
    next()
  })
  app.use(express.json({ limit: '64kb' }))
  const preview = env.PHONE_DEMO === 'true'
  if (preview)
    app.use((req, res, next) => {
      const allowed = ['/api/chat', '/api/connect/confirm', '/api/connect/discover']
      if (
        (req.method === 'POST' && !allowed.includes(req.path)) ||
        req.path.startsWith('/mcp') ||
        (req.path === '/api/connect/discover' && req.body?.simulate !== true)
      )
        return res.status(403).json({ error: '手机演示只开放模拟灯。' })
      next()
    })
  const speech = speechRoutes(app, env)
  const simulated = !!pairing?.simulated
  home.simulated = simulated
  const canPair = !!pairing && !home.real
  if (canPair) installPairing(app, dir, pairing, env.HA_WRITE !== 'false')
  const mode = simulated ? 'simulated' : home.real ? 'connected' : 'empty'
  app.use('/api', (req, res, next) => {
    const expected = req.get('X-Qijing-Mode')
    if (req.method === 'POST' && expected && expected !== mode)
      return res.status(409).json({ error: '家庭连接已变化，请刷新后重新确认。' })
    next()
  })
  const view = () => ({
    studio,
    presets: hub.presets(),
    agent: agent.snapshot(),
    devices: home.devices,
    profile: home.state.profile,
    logs: home.state.logs,
    environment: home.environment,
    real: home.real,
    canPair,
    speech,
    simulated,
    preview,
    write: home.write,
    model: model?.model ?? null,
    scenes: home.empty ? {} : scenes(home.state.profile),
  })
  app.locals.connected = async () => {
    await home.refresh()
    const light = home.devices[0]
    const answer =
      (simulated ? '模拟家庭里，' : '') +
      (light.offline
        ? '我暂时读不到' + light.name + '，请检查设备是否在线。'
        : '我能读到' +
          light.name +
          '了，现在' +
          (light.on ? '亮着' : '关着') +
          '。' +
          (home.write && home.state.profile.control
            ? '想试试' + (light.on ? '关灯' : '开灯') + '吗？'
            : '我只能查看，不会动它。'))
    return { ...view(), ok: true, answer }
  }
  app.get('/api/state', async (req, res) => {
    await agent.poll()
    res.json(view())
  })
  app.get('/api/ha', (_, res) => res.json(hub.describe()))
  const streams = new Set()
  app.locals.retire = () => {
    hub.stop()
    for (const stream of streams) stream.end()
  }
  app.get('/api/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }).flushHeaders()
    streams.add(res)
    res.on('close', () => streams.delete(res))
  })
  app.locals.sync = async () => {
    await agent.poll()
    const event = 'data: ' + JSON.stringify(view()) + '\n\n'
    for (const res of streams) res.write(event)
  }
  app.post('/api/agent/demo', async (req, res) => {
    await agent.simulate(req.body.kind)
    res.json(view())
  })
  app.post('/api/agent/decision', async (req, res) => {
    const answer = await agent.respond(req.body)
    res.json({ ...view(), answer })
  })
  app.post('/api/agent/forget', async (req, res) => {
    agent.forget()
    res.json(view())
  })
  app.post('/api/device', async (req, res) => {
    const device = await home.set(command.parse(req.body), '手动')
    await agent.reconcile()
    res.json({ ...view(), device })
  })
  app.post('/api/scene', async (req, res) => {
    const result = await home.run(
      (home.real ? z.string() : z.enum(Object.keys(sceneNames))).parse(req.body.scene),
      '手动',
    )
    await agent.reconcile()
    res.json({ ...view(), result })
  })
  app.post('/api/profile', async (req, res) => {
    home.configure(req.body)
    await agent.reconcile()
    res.json(view())
  })
  app.post('/api/chat', async (req, res) => {
    const message = conversation.parse(req.body)
    if (/eyJ[\w-]+\.[\w-]+\.[\w-]+|^Bearer\s+|^sk-[a-zA-Z0-9_-]{16,}/i.test(message.text))
      throw Error('请把令牌填写在授权框里。')
    if (simulated && /^(退出|结束|停止)模拟(家庭|接入|体验)?[。！!？?]?$/.test(message.text)) {
      pairing.activate()
      return res.json({ reload: true })
    }
    const welcome = await introduction(message.text, home, canPair, simulated)
    if (preview && welcome?.panel === 'connect')
      return res.json({
        ...view(),
        answer: '这里是模拟体验，我们先试试模拟灯吧。',
        panel: 'simulate',
      })
    if (welcome) return res.json({ ...view(), ...welcome })
    if (home.empty && (!model || /家里|开灯|关灯|温度|空调|主灯|窗帘|电视/.test(message.text)))
      return res.json({
        ...view(),
        answer: '我还看不到家里的设备。跟我说“模拟接入”就能先试一盏灯，或者说“接入我家的灯”。',
      })
    const answer = await agent.converse(message.text, message.proposalId)
    const reply = answer ? { answer } : await chat(home, model, message)
    await agent.reconcile()
    res.json({ ...view(), ...reply })
  })
  app.post('/mcp', async (req, res) => {
    const server = gateway(home)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
    await agent.reconcile()
  })
  app.all('/mcp', (_, res) => res.sendStatus(405))
  app.use('/vision', express.static('node_modules/@mediapipe/tasks-vision/wasm'))
  app.use(express.static('dist'))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    const bad = err instanceof z.ZodError || err instanceof SyntaxError
    res.status(400).json({ error: bad ? '请检查设备、数值或消息格式' : err.message })
  })
  return app
}
