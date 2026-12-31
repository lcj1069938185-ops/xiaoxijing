export async function introduction(text, home, canPair, simulated) {
  if (!home.real && !canPair) return
  const t = text.replace(/[，。！？!?\s]/g, '')
  const lamp = home.devices.length === 1 && home.devices[0].paired ? home.devices[0] : null
  if (lamp) {
    const room = text
      .trim()
      .replace(/[。！!]+$/, '')
      .match(
        /^(?:记住[，,]?)?(?:这盏灯|这台灯|灯|它)(?:放|装)?在(客厅|卧室|主卧|次卧|餐厅|阳台|书房|厨房|玄关|走廊|儿童房|卫生间|浴室|衣帽间|客房|北卧)(?:里|里面)?$/,
      )
    if (room) {
      home.placeLamp(room[1])
      return {
        answer:
          '记住了，' +
          lamp.name +
          '在' +
          room[1] +
          '。' +
          (simulated ? '这次模拟结束后，记录也会清空。' : '以后可以按房间叫我开关灯。'),
      }
    }
    if (/^(?:这盏灯|灯|它)(?:放|装)?在(?:哪|什么|哪个|.+吗)|^家里有哪些房间$|^你记得灯在哪/.test(t))
      return {
        answer:
          lamp.room === '未分区'
            ? '我还不知道' + lamp.name + '在哪儿。可以告诉我“这盏灯在书房”。'
            : '我记得' + lamp.name + '在' + lamp.room + '。',
      }
  }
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
  if (lamp?.room === '未分区') parts.push('这盏灯在哪个房间呀？')
  return { answer: parts.join('') }
}
