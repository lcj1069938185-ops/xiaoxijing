// 只做一次本机清点，不将原始实体数据传给模型或写入磁盘。
const { HA_URL, HA_TOKEN } = process.env
if (!HA_URL || !HA_TOKEN) throw Error('请在 .env 中填写 HA_URL 和 HA_TOKEN')
const result = await fetch(new URL('/api/states', HA_URL), {
  headers: { Authorization: 'Bearer ' + HA_TOKEN },
  redirect: 'error',
  signal: AbortSignal.timeout(10000),
})
if (!result.ok) throw Error('Home Assistant 返回 ' + result.status)
for (const d of await result.json()) {
  if (/^(light|media_player|cover|climate|fan)\./.test(d.entity_id)) {
    console.log(d.entity_id, JSON.stringify(d.attributes?.friendly_name || ''))
  }
}
