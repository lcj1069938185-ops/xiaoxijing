import { timingSafeEqual } from 'node:crypto'
export function phoneAccess(env, req, res) {
  const origin = env.PHONE_DEMO === 'true' ? 'https://' + req.get('Host') : env.PHONE_ORIGIN
  if (
    !req.socket.encrypted ||
    'https://' + req.get('Host') !== origin ||
    (req.get('Origin') && req.get('Origin') !== origin)
  ) {
    res.sendStatus(403)
    return false
  }
  const expected = Buffer.from(
    'Basic ' + Buffer.from('xiaoqi:' + env.PHONE_PASSWORD).toString('base64'),
  )
  const actual = Buffer.from(req.get('Authorization') || '')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    res.set('WWW-Authenticate', 'Basic realm="Xiaoqi"').sendStatus(401)
    return false
  }
  res.set({ 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' })
  return true
}
