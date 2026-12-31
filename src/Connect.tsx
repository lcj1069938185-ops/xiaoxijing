import { useState } from 'react'
import { request } from './types'

type Discovery = {
  ticket: string
  lights: { id: string; name: string; on: boolean }[]
  allowWrite: boolean
}

export function Connect({ done, simulate }: { done: () => void; simulate: boolean }) {
  const [found, setFound] = useState<Discovery>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <form
      className="pairing"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const form = new FormData(e.currentTarget)
        setBusy(true)
        setError('')
        try {
          if (!found) {
            setFound(
              await request(
                'connect/discover',
                simulate ? { simulate: true } : { url: form.get('url'), token: form.get('token') },
              ),
            )
          } else {
            await request('connect/confirm', {
              ticket: found.ticket,
              entity: form.get('entity'),
              slot: form.get('slot'),
              write: form.has('write'),
            })
            done()
          }
        } catch (err) {
          setError((err as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      {!found ? (
        simulate ? (
          <p>
            我会连接这台电脑上的模拟家庭，查找在线的灯。这次体验不会操作真实设备，也不需要你提供账号或令牌。
          </p>
        ) : (
          <>
            <p>
              先确认你在 Home Assistant 里能开关这盏灯。还没装好？
              <a
                href="https://www.home-assistant.io/installation/"
                target="_blank"
                rel="noreferrer"
              >
                查看安装说明
              </a>
            </p>
            <label>
              Home Assistant 地址
              <input required type="url" name="url" placeholder="http://homeassistant.local:8123" />
            </label>
            <label>
              长期访问令牌
              <input
                required
                name="token"
                type="password"
                autoComplete="off"
                placeholder="只在这里粘贴"
              />
            </label>
            <p>
              在 Home Assistant 的个人资料 → 安全中创建令牌。请核对地址，优先使用
              HTTPS。令牌拥有该账号的权限，确认后保存在运行小栖的电脑上，不发给模型。
            </p>
          </>
        )
      ) : (
        <>
          <p>找到了 {found.lights.length} 盏在线的灯。你想让我认识哪一盏？</p>
          <label>
            选择一盏灯
            <select required name="entity" defaultValue="">
              <option value="" disabled>
                请选择
              </option>
              {found.lights.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} · {l.on ? '开' : '关'} · {l.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            家里怎么叫它
            <select name="slot" defaultValue="" required>
              <option value="" disabled>
                选择对应位置
              </option>
              <option value="light">客厅主灯</option>
              <option value="lamp">床头灯</option>
            </select>
          </label>
          {found.allowWrite ? (
            <label>
              <input type="checkbox" name="write" /> 允许小栖和本机 MCP 客户端控制这盏灯
            </label>
          ) : (
            <p>部署时已指定只读。</p>
          )}
          <p>
            默认只能查看。确认不会开关灯。
            {simulate ? '说“退出模拟”就能回到未接入状态。' : '以后可在 Home Assistant 中撤销令牌。'}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setFound(undefined)
              setError('')
            }}
          >
            重新查找
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="sheet-action" disabled={busy}>
        {busy ? '请稍等…' : found ? '确认接入' : '查找在线的灯'}
      </button>
    </form>
  )
}
