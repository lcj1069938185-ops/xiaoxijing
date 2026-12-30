import { useState } from 'react'
import { LockKeyhole, UnlockKeyhole, Trash2, Check, DoorOpen, PanelTop, Plus } from 'lucide-react'
import {
  billable,
  edge,
  facing,
  overlap,
  editEdge,
  sides,
  shell,
  length,
  gapLine,
  type Side,
} from './geometry'
import { type Design, scale } from './design'
type Props = {
  p: Design
  r: Design['rooms'][number]
  change: (p: Design) => void
  msg: (s: string) => void
}
export function StructurePanel({ p, r, change, msg, mark }: Props & { mark: (s: Side) => void }) {
  const [side, setSide] = useState<Side>('北')
  const [index, pick] = useState(-1)
  const [kind, select] = useState<'window' | 'door'>('door')
  const [width, setWidth] = useState('0.9'),
    [offset, place] = useState('0.2')
  const line = edge(r, side),
    locked = p.protected?.some((l) => overlap(l, line) > 0.001)
  const filled = shell(p).reduce((sum, l) => sum + overlap(l, line), 0)
  const gaps = (p.openings || [])
    .map((o, i) => ({ o, i }))
    .filter(({ o }) => facing(r, gapLine(o)) === side)
  const chosen = gaps.find((g) => g.i === index)
  function reset() {
    pick(-1)
    place('0.2')
    setWidth('.9')
    select('door')
  }
  function update(what: Parameters<typeof editEdge>[3], id = -1) {
    try {
      change(editEdge(p, r, side, what, Number(offset), Number(width), id))
      reset()
      msg('已更新' + r.name + side + '侧墙体，可撤销')
    } catch (e) {
      msg((e as Error).message)
    }
  }
  return (
    <div className="structure-panel">
      <div className="side-choice">
        {sides.map((s) => (
          <button
            className={s === side ? 'on' : ''}
            key={s}
            onClick={() => {
              setSide(s)
              reset()
              mark(s)
            }}
          >
            {s}侧
          </button>
        ))}
      </div>
      <div className="edge-info">
        <span>
          {side}侧 · {length(line).toFixed(2)} m
        </span>
        <button
          onClick={() => {
            change({
              ...p,
              protected: locked
                ? p.protected?.filter((l) => overlap(l, line) < 0.001)
                : [...(p.protected || []), line],
            })
            msg(locked ? '已解除编辑锁定' : '已锁定此墙面，避免误改')
          }}
        >
          {locked ? <LockKeyhole /> : <UnlockKeyhole />}
          {locked ? '已锁定' : '锁定编辑'}
        </button>
      </div>
      {gaps.map(({ o, i }) => (
        <div className="gap-row" key={i}>
          <button
            disabled={locked}
            onClick={() => {
              select(o.kind)
              pick(i)
              setWidth(String(scale(o.w)))
              place(String(scale(o[o.axis] - o.w / 2 - r[o.axis])))
            }}
          >
            {o.kind === 'door' ? <DoorOpen /> : <PanelTop />}
            {o.kind === 'door' ? '门' : '窗'} · {o.w.toFixed(2)} m　编辑
          </button>
          <button title="移除开口" disabled={locked} onClick={() => update('erase', i)}>
            <Trash2 />
          </button>
        </div>
      ))}
      {!locked && (
        <>
          <div className="ed-pair">
            <button
              className="ed-border"
              onClick={() => update('wall')}
              disabled={filled > length(line) - 0.001}
            >
              补齐墙体
            </button>
            <button className="ed-border" disabled={filled < 0.001} onClick={() => update('open')}>
              打通共用墙
            </button>
          </div>
          <div className="ed-trio">
            <label>
              开口
              <select value={kind} onChange={(e) => select(e.target.value as 'door' | 'window')}>
                <option value="door">门</option>
                <option value="window">窗</option>
              </select>
            </label>
            <label>
              起点 m
              <input
                type="number"
                step=".05"
                min="0"
                value={offset}
                onChange={(e) => place(e.target.value)}
              />
            </label>
            <label>
              宽度 m
              <input
                type="number"
                step=".05"
                min=".25"
                value={width}
                onChange={(e) => setWidth(e.target.value)}
              />
            </label>
          </div>
          <button
            className="ed-primary"
            disabled={!offset || !width}
            onClick={() => update(kind, chosen ? index : -1)}
          >
            {chosen ? <Check /> : <Plus />}
            {chosen ? '更新开口' : '添加开口'}
          </button>
          {chosen && (
            <button className="txt" onClick={reset}>
              取消编辑
            </button>
          )}
        </>
      )}
      <p>横墙从左、竖墙从上起算。开口会补齐所在边的墙体。编辑锁定仅用于保护设计，无法判断承重关系。</p>
    </div>
  )
}
export function BudgetScope({ p, change }: Pick<Props, 'p' | 'change'>) {
  const total = p.rooms.filter((r) => billable(p, r.name))
  return (
    <details className="scope">
      <summary>
        施工范围 · {total.length} 个区域 / {total.reduce((s, r) => s + r.w * r.d, 0).toFixed(1)} m²
      </summary>
      <p>仅勾选区域的材料与物品参与估算。墙漆根据实际墙段扣除开口。</p>
      {p.rooms.map((r) => (
        <label key={r.name}>
          <input
            type="checkbox"
            checked={billable(p, r.name)}
            onChange={(e) => change({ ...p, billable: { ...p.billable, [r.name]: e.target.checked } })}
          />
          {r.name}
          <small>{(r.w * r.d).toFixed(1)} m²</small>
        </label>
      ))}
    </details>
  )
}
