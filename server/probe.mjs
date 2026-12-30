import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
const { HA_URL, HA_TOKEN } = process.env
if (!HA_URL || !HA_TOKEN) throw Error('请在 .env 中填写 HA_URL 和 HA_TOKEN')
const url = new URL('/api/mcp/assist', HA_URL)
const client = new Client({ name: 'qijing-readonly-probe', version: '1.0.0' })
try {
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: 'Bearer ' + HA_TOKEN }, redirect: 'error' },
    }),
  )
  let cursor
  do {
    const page = await client.listTools({ cursor })
    for (const t of page.tools)
      console.log(t.name, Object.keys(t.inputSchema.properties ?? {}).join(', '))
    cursor = page.nextCursor
  } while (cursor)
} catch {
  console.error('无法列出 HA 原生 MCP 工具，请核对网络、令牌和设备控制端点 /api/mcp/assist。')
  process.exitCode = 1
} finally {
  await client.close()
}
