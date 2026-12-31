import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { runtime } from './runtime.mjs'

const file = '.data/phone-preview/preview.env'
if (existsSync(file)) process.loadEnvFile(file)
const { TLS_CERT, TLS_KEY, PORT, PHONE_PASSWORD } = process.env
if (!TLS_CERT || !TLS_KEY) {
  console.error('手机演示需要 HTTPS 证书和私钥。请按 DEPLOY.md 设置 TLS_CERT 和 TLS_KEY。')
  process.exitCode = 1
} else {
  const password = PHONE_PASSWORD || randomBytes(12).toString('base64url')
  const server = runtime({ PHONE_DEMO: 'true', PHONE_PASSWORD: password, TLS_CERT, TLS_KEY })
  server.listen(Number(PORT || 5174), '0.0.0.0', () => {
    console.log('独立模拟家庭已启动，账号 xiaoqi。')
    if (!PHONE_PASSWORD) console.log('本次临时口令 ' + password)
    for (const addresses of Object.values(networkInterfaces()))
      for (const item of addresses ?? [])
        if (!item.internal && item.family === 'IPv4')
          console.log('https://' + item.address + ':' + server.address().port)
  })
}
