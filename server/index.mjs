import { runtime } from './runtime.mjs'
import { existsSync } from 'node:fs'
if (existsSync('.env')) process.loadEnvFile('.env')
const port = Number(process.env.PORT || 5173)
const origin =
  process.env.PHONE_DEMO === 'true' ? 'https://0.0.0.0:' + port : process.env.PHONE_ORIGIN
runtime(process.env, '.data').listen(port, origin ? '0.0.0.0' : '127.0.0.1', () =>
  console.log('栖境 ' + (origin || 'http://127.0.0.1:' + port)),
)
