import express from 'express'
import { z } from 'zod'

const formats = new Map([
  ['audio/webm', 'webm'],
  ['audio/mp4', 'mp4'],
  ['audio/ogg', 'ogg'],
  ['audio/wav', 'wav'],
])
const speech = z.object({ text: z.string().trim().min(1).max(1200) }).strict()

export function speechRoutes(app, env) {
  const input = Boolean(env.VOICE_BASE_URL && env.VOICE_STT_MODEL)
  const output = Boolean(env.VOICE_BASE_URL && env.VOICE_TTS_MODEL && env.VOICE_NAME)
  if (env.PHONE_DEMO === 'true' || (!input && !output)) return { input: false, output: false }

  const base = env.VOICE_BASE_URL.replace(/\/+$/, '')
  const address = new URL(base)
  if (
    address.username ||
    address.password ||
    address.search ||
    address.hash ||
    !['https:', 'http:'].includes(address.protocol)
  )
    throw Error('语音服务地址格式不正确')

  async function post(path, body, signal) {
    const headers = {}
    if (env.VOICE_API_KEY) headers.Authorization = 'Bearer ' + env.VOICE_API_KEY
    if (typeof body === 'string') headers['Content-Type'] = 'application/json'
    const result = await fetch(base + '/audio/' + path, {
      method: 'POST',
      body,
      headers,
      redirect: 'error',
      signal,
    }).catch(() => null)
    if (!result?.ok) throw Error('语音服务暂时没有响应。')
    return result
  }
  function signal(res) {
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    return AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
  }

  if (output)
    app.post('/api/speech', async (req, res) => {
      const { text } = speech.parse(req.body)
      const response = await post(
        'speech',
        JSON.stringify({
          model: env.VOICE_TTS_MODEL,
          voice: env.VOICE_NAME,
          input: text,
          response_format: 'mp3',
        }),
        signal(res),
      )
      if (
        !/^(?:audio\/|application\/octet-stream)/i.test(response.headers.get('content-type') || '')
      )
        throw Error('语音服务没有返回声音。')
      res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'audio/mpeg' })
      for await (const chunk of response.body) {
        if (res.destroyed) break
        res.write(chunk)
      }
      res.end()
    })
  if (input)
    app.post(
      '/api/transcribe',
      express.raw({ type: 'audio/*', limit: '4mb' }),
      async (req, res) => {
        const type = req.get('content-type')?.split(';')[0]
        if (!formats.has(type) || !Buffer.isBuffer(req.body) || !req.body.length)
          return res.status(415).json({ error: '这段录音无法识别，请重新说一次。' })
        const form = new FormData()
        form.set('model', env.VOICE_STT_MODEL)
        form.set('file', new Blob([req.body], { type }), 'speech.' + formats.get(type))
        const response = await post('transcriptions', form, signal(res))
        const result = await response.json().catch(() => null)
        const text = typeof result?.text === 'string' ? result.text.trim() : ''
        if (!text) throw Error('没听清，可以再说一遍吗？')
        if (text.length > 500) throw Error('这次说得有点长，请分两次说。')
        res.set('Cache-Control', 'no-store').json({ text })
      },
    )
  return { input, output }
}
