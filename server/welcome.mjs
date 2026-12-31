export async function introduction(text, home, canPair, simulated) {
  if (!home.real && !canPair) return
  const t = text.replace(/[，。！？!?\s]/g, '')
  const name = /^(?:我叫|叫我|可以叫我|以后叫我)([\p{L}0-9·]{1,12})$/u.exec(t)
  if (name) {
    const nickname = name[1]
    home.configure({ ...home.state.profile, nickname })
    return {
      answer:
        nickname +
        '，记住啦。' +
        (home.real ? '今天想让我帮你做什么？' : '想先试试的话，跟我说“模拟接入”就好。'),
    }
  }
  if (
    canPair &&
    /^(?:我想|想|试试|开始|体验|来)?(?:模拟接入|模拟家庭|模拟设备|模拟智能家居|试试模拟|模拟一下|体验一下模拟|用模拟设备)$/.test(
      t,
    )
  )
    return { answer: '我来找找模拟家庭里的灯。选一盏，我们一起试试。', panel: 'simulate' }
  if (/^(?:我)?(?:还)?(?:没有|没装|没用|不知道什么是)(?:HomeAssistant|HA)$/i.test(t))
    return {
      answer:
        'Home Assistant 是帮我和家电沟通的软件。先在家里的电脑或服务器上装好它，添加灯并试试开关。你家的灯是什么品牌和型号？',
      guide: true,
    }

  if (
    !/(?:接入|连接|绑定|接上|接一盏|连上|添加设备|你还(?:缺|需要)|你能做什么|你能控制|你能看到|有哪些设备$|家里有什么设备$|^HomeAssistant$|^我有HA$)/i.test(
      t,
    )
  )
    return
  if (!home.real) {
    const setup =
      /接入|连接|绑定|接上|接一盏|连上|添加设备|HomeAssistant|我有HA/i.test(t) &&
      !/不|别|取消|接入情况|接入了|连上了|连接状态/.test(t)
    return {
      answer:
        '我还没接入真实设备。' +
        (setup && canPair
          ? '如果你在 Home Assistant 里已经能开关灯，我们就从那盏灯开始。令牌只填在授权框里。'
          : '我可以通过 Home Assistant 接入灯。准备好后，跟我说“接入一盏灯”。'),
      ...(setup && canPair ? { panel: 'connect' } : {}),
    }
  }
  const devices = await home.refresh()
  const online = devices.filter((d) => !d.offline)
  const offline = devices.filter((d) => d.offline)
  const presets = home.hub.presets().filter((p) => p.available)
  const status = home.hub.describe().status
  const parts = [
    simulated ? '这是模拟家庭。' : '',
    status === '实时连接' ? '我能实时收到家里的变化。' : '设备实时更新暂不可用（' + status + '）。',
  ]
  if (online.length)
    parts.push(
      '我能读到' + online.map((d) => d.name + (d.on ? '（开）' : '（关）')).join('、') + '。',
    )
  if (offline.length)
    parts.push(offline.map((d) => d.name).join('、') + '暂时读不到，请检查设备和授权。')
  if (presets.length) parts.push('可用场景有' + presets.map((p) => p.name).join('、') + '。')
  if (!devices.length && !presets.length)
    parts.push('还没有授权给我的灯或可用场景。请让部署助手检查设备映射。')
  else if (!home.write || !home.state.profile.control) parts.push('我现在只能查看。')
  else if (online.length) parts.push('你可以让我开关' + online[0].name + '。')
  return { answer: parts.join('') }
}
