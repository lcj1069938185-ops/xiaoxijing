import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import { buildApp } from '../server/app.mjs'
import { runtime } from '../server/runtime.mjs'

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}
test('语音服务按需启用，使用独立密钥，录音直接转发给识别服务', async (t) => {
  const mock = express()
  const calls = []
  mock.post('/v1/audio/speech', express.json(), (req, res) => {
    calls.push({ auth: req.get('authorization'), body: req.body })
    res.type('audio/mpeg').send(Buffer.from('sample-mp3'))
  })
  mock.post(
    '/v1/audio/transcriptions',
    express.raw({ type: 'multipart/form-data' }),
    (req, res) => {
      calls.push({ auth: req.get('authorization'), body: req.body.toString() })
      res.json({ text: '  关掉客厅主灯  ' })
    },
  )
  const env = {
    VOICE_BASE_URL: (await serve(t, mock)) + '/v1',
    VOICE_API_KEY: 'test-voice-secret',
    VOICE_NAME: 'demo',
    VOICE_TTS_MODEL: 'read',
    VOICE_STT_MODEL: 'hear',
  }
  const url = await serve(t, buildApp(env))
  const info = await fetch(url + '/api/state').then((r) => r.json())
  assert.deepEqual(info.speech, { input: true, output: true })
  assert.doesNotMatch(JSON.stringify(info), /test-voice-secret/)
  const read = await fetch(url + '/api/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '我在听。' }),
  })
  assert.equal(await read.text(), 'sample-mp3')
  assert.deepEqual(calls[0], {
    auth: 'Bearer test-voice-secret',
    body: { model: 'read', voice: 'demo', input: '我在听。', response_format: 'mp3' },
  })
  const send = (type) =>
    fetch(url + '/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': type },
      body: 'sample-audio',
    })
  assert.equal((await send('text/plain')).status, 415)
  assert.equal((await send('audio/unknown')).status, 415)
  const result = await send('audio/webm')
  assert.equal((await result.json()).text, '关掉客厅主灯')
  assert.equal(calls.length, 2)
  assert.equal(calls[1].auth, 'Bearer test-voice-secret')
  assert.match(calls[1].body, /speech.webm/)
  assert.match(calls[1].body, /sample-audio/)
  assert.match(calls[1].body, /hear/)
  const disabled = await serve(t, buildApp())
  assert.equal(
    (
      await fetch(disabled + '/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/webm' },
        body: 'test',
      })
    ).status,
    404,
  )
  assert.equal(calls.length, 2)
})
test('只允许隔离演示使用短口令，真实手机模式仍需要强密码', () => {
  assert.throws(
    () => runtime({ PHONE_ORIGIN: 'https://localhost', PHONE_PASSWORD: 'abcdef' }, ''),
    /16/,
  )
  assert.throws(() => runtime({ PHONE_DEMO: 'true', PHONE_PASSWORD: 'abc' }, ''), /6/)
  assert.throws(() => runtime({ PHONE_DEMO: 'true', HA_URL: 'http://localhost' }, ''), /独立模拟/)
})
