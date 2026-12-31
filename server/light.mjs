import { detail } from './home.mjs'

const digits = '零一二三四五六七八九'
function percent(token) {
  if (/^\d{1,3}$/.test(token)) return Number(token)
  if (token === '一百') return 100
  if (token.length === 1 && digits.includes(token)) return digits.indexOf(token)
  const m = token.match(/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/)
  if (m) return (m[1] ? digits.indexOf(m[1]) : 1) * 10 + digits.indexOf(m[2])
}

// A paired lamp keeps its HA name. A request for another room must never fall back to it.
export async function lampReply(text, lamp, call) {
  const { name, room, id } = lamp
  const report = () =>
    lamp.offline ? '我暂时读不到' + name + '的状态。' : name + detail(lamp) + '。'
  let t = text
    .replace(/[，。！!\s]/g, '')
    .replace(/^(?:小栖)?(?:请|帮我|麻烦你|给我|我想)?(?:把|将)?/, '')
  if (/不|别|取消|禁止|定时|分钟后|小时后|明天|如果|假如|每天|稍后|等会|以后|待会/.test(t))
    return '好，我没有动' + name + '。'
  if (lamp.offline) return report()
  const targets = [name, '这盏灯', '那盏灯', '它', '灯光', '灯']
  if (room !== '未分区') targets.push(room + '的灯', room + '灯')
  if (name.endsWith('主灯')) targets.push('主灯')
  if (name.endsWith('床头灯')) targets.push('床头灯')
  for (const word of targets.sort((a, b) => b.length - a.length)) {
    if (t.includes(word)) {
      t = t.replace(word, '')
      break
    }
  }
  if (/灯|卧室|客厅|厨房|阳台|书房|玄关|餐厅|厕所|主卧|次卧|浴室/.test(t))
    return '我只接入了' + name + '，没有操作其他灯。'
  if (/吗|么|呢|[？?]|亮着|开着|关着|状态|多少|查看|查询|怎么样|有没有/.test(t)) return report()
  t = t.replace(/(?:一下|吧|啦|呀|了)$/, '')
  let args
  if (/^(?:打开|开启|开|点亮|开一下)$/.test(t)) args = { on: true }
  else if (/^(?:关|关掉|关闭|关上|熄灭)$/.test(t)) args = { on: false }
  else if (/^(?:再)?(?:调)?(?:亮|暗|高|低)(?:一点点?|一些|点)?$/.test(t)) {
    if (!lamp.on || lamp.value == null) return name + '现在' + detail(lamp) + '，想要多少亮度？'
    const value = Math.max(1, Math.min(100, lamp.value + (/[暗低]/.test(t) ? -10 : 10)))
    if (value === lamp.value) return report()
    args = { value }
  } else {
    const match = t.match(
      /^(?:的)?(?:亮度)?(?:调(?:整)?(?:到|成|为)?|设(?:置)?(?:到|成|为)?|改成|开到|亮度)(?:百分之)?([零一二三四五六七八九十百\d]+)[%％]?$/,
    )
    if (match) {
      const value = percent(match[1])
      if (!value || value > 100) return '亮度可以调到 1% 到 100%。要关灯，直接说“关灯”就好。'
      args = { value }
    }
  }
  if (!args) return '我现在能看到' + name + '。可以跟我说“开灯”“再暗一点”，或者问我“灯亮着吗”。'
  const d = await call('set_device', { id, ...args })
  if (d.offline) return '我发出了指令，但暂时读不到' + name + '的状态。'
  if (args.on != null ? d.on !== args.on : !d.on || d.value !== args.value)
    return '指令已发出，目前读到' + name + detail(d) + '。'
  return name + detail(d) + '。'
}
