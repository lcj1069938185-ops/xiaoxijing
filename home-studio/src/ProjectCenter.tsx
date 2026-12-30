import { useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Camera,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  DoorOpen,
  FolderOpen,
  House,
  Layers3,
  Plus,
  ScanLine,
  Trash2,
  Undo2,
  Archive,
  ArrowLeft,
  GitCompareArrows,
  ChevronDown,
} from 'lucide-react'
import { estimate, layoutOf, money, smart, type Design, finishes } from './design'
import { type Entry, type Journey, type Library, area, date, count } from './projects'
import { extent } from './design'

export function Blueprint({ plan }: { plan: Design }) {
  const model = layoutOf(plan)
  const x0 = Math.min(...plan.rooms.map((r) => r.x)),
    z0 = Math.min(...plan.rooms.map((r) => r.z))
  const w = Math.max(...plan.rooms.map((r) => r.x + r.w)) - x0,
    h = Math.max(...plan.rooms.map((r) => r.z + r.d)) - z0
  return (
    <svg
      className="blueprint"
      role="img"
      aria-label={plan.name + ' 平面图'}
      viewBox={[x0 - 0.35, z0 - 0.35, w + 0.7, h + 0.7].join(' ')}
    >
      {model.rooms.map((r, i) => (
        <rect
          key={i}
          x={r.x}
          y={r.z}
          width={r.w}
          height={r.d}
          fill={finishes[r.material]?.[1] || '#d2d5d2'}
          opacity=".75"
        />
      ))}
      {plan.items.map((p, i) => {
        const [w, d] = extent(p)
        return (
          <rect
            key={i}
            x={p.x - w / 2}
            y={p.z - d / 2}
            width={w}
            height={d}
            rx=".05"
            fill={p.color}
            stroke="#515b56"
            strokeWidth=".024"
          />
        )
      })}
      {model.walls.map(([x, y, a, b], i) => (
        <line
          key={i}
          x1={x}
          y1={y}
          x2={a}
          y2={b}
          stroke="currentColor"
          strokeWidth=".13"
          strokeLinecap="square"
        />
      ))}
      {model.windows.map(([x, y, a, b], i) => (
        <line key={i} x1={x} y1={y} x2={a} y2={b} stroke="#6bada9" strokeWidth=".08" />
      ))}
    </svg>
  )
}

type HomeProps = {
  library: Library
  begin: (j: Journey) => void
  resume: (e: Entry) => void
  open: (m: string) => void
}
export function Welcome({ library, begin, resume, open }: HomeProps) {
  const plans = Object.values(library)
    .filter((e) => !e.archived)
    .sort((a, b) => b.updated - a.updated)
  const recent = plans[0]
  return (
    <div className="welcome-studio intro">
      <div className="intro-copy">
        <h2>{recent ? '继续设计你的家' : '从你的家开始'}</h2>
        <p>{recent ? '打开最近的方案，或开始一个新项目。' : '选一个起点，用自己的户型图或样板房开始。'}</p>
      </div>
      {recent && (
        <button className="recent-card project-link" onClick={() => resume(recent)}>
          <Blueprint plan={recent.plan} />
          <div>
            <small>上次编辑 · {date(recent.updated)}</small>
            <b>{recent.plan.name}</b>
            <small>{recent.title}</small>
          </div>
          <ArrowRight />
        </button>
      )}
      <div className="journey-list">
        {(['buy', 'live'] as const).map((j, i) => (
          <button className={'journey ' + (i ? 'lived' : '')} key={j} onClick={() => begin(j)}>
            <span>{i ? <Camera /> : <House />}</span>
            <div>
              <b>{i ? '还原已入住的家' : '看房与装修'}</b>
              <small>{i ? '用全屋视频还原布局，关联设备' : '选材、摆家具，试住并核算预算'}</small>
            </div>
            <ChevronRight />
          </button>
        ))}
      </div>
      {recent && (
        <button className="all-projects" onClick={() => open('library')}>
          <FolderOpen />
          查看全部项目与方案 <span>{plans.length}</span>
          <ChevronRight />
        </button>
      )}
      <div className="intro-footer">
        <button onClick={() => open('import')}>
          <FolderOpen />
          打开本地方案
        </button>
        <button onClick={() => open('guide')}>
          使用指南 <ArrowUpRight />
        </button>
      </div>
    </div>
  )
}

type ManagerProps = {
  mode: string
  active?: Entry
  library: Library
  resume: (e: Entry) => void
  save: (all: Library) => boolean
  open: (s: string) => void
  notice: (s: string) => void
  apply: (e: Entry) => void
}
export function Manager({ mode, active, library, resume, save, open, notice, apply }: ManagerProps) {
  const [archive, showArchive] = useState(false)
  const entries = Object.values(library).sort((a, b) => b.updated - a.updated)
  const visible = entries.filter((e) => !e.archived)
  const [left, L] = useState(active?.id || visible[0]?.id)
  const [right, R] = useState(
    visible.find((e) => e.id !== left && e.group === library[left]?.group)?.id ||
      visible.find((e) => e.id !== left)?.id,
  )
  const [name, setName] = useState(active?.plan.name || '')
  const [title, setTitle] = useState(active?.title || '')
  const [version, V] = useState('')
  const [variant, alternate] = useState((active?.title || '') + ' · 备选')
  const [query, search] = useState('')
  function store(entry: Entry, toast: string) {
    if (save({ ...library, [entry.id]: entry })) {
      notice(toast)
      return true
    }
    return false
  }
  if (mode === 'versions' && active) {
    const update = () => {
      const all = { ...library }
      for (const e of entries)
        if (e.group === active.group) all[e.id] = { ...e, plan: { ...e.plan, name: name.trim() } }
      const updated = { ...all[active.id], title: title.trim(), updated: Date.now() }
      all[active.id] = updated
      if (save(all)) {
        apply(updated)
        notice('项目名称和方案名称已更新')
      }
    }
    return (
      <div className="manage">
        <div className="ed-pair">
          <label>
            项目名称
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={36} />
          </label>
          <label>
            方案名称
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={32} />
          </label>
        </div>
        <button className="ed-border" disabled={!name.trim() || !title.trim()} onClick={update}>
          更新名称
        </button>
        <h3>保留当前设计，试另一种方案</h3>
        <div className="inline-action">
          <input
            value={variant}
            maxLength={40}
            aria-label="新方案名称"
            onChange={(e) => alternate(e.target.value)}
          />
          <button
            className="ed-primary"
            disabled={!variant.trim()}
            onClick={() => {
              const e = {
                ...active,
                id: crypto.randomUUID(),
                title: variant.trim(),
                updated: Date.now(),
                versions: [],
              }
              if (store(e, '已保留原方案，正在编辑副本')) resume(e)
            }}
          >
            <Copy />
            另存方案
          </button>
        </div>
        <button className="ed-border" disabled={visible.length < 2} onClick={() => open('compare')}>
          <GitCompareArrows />
          对比两套方案
        </button>
        <h3>版本历史</h3>
        <div className="inline-action">
          <input
            placeholder="例如，改造客厅前"
            aria-label="版本备注"
            value={version}
            maxLength={40}
            onChange={(e) => V(e.target.value)}
          />
          <button
            className="ed-primary"
            onClick={() => {
              const id = crypto.randomUUID(),
                time = Date.now()
              if (
                store(
                  {
                    ...active,
                    updated: time,
                    versions: [
                      { id, time, title: version.trim() || '手动保存', plan: active.plan },
                      ...active.versions,
                    ].slice(0, 12),
                  },
                  '版本已保存',
                )
              )
                V('')
            }}
          >
            保存版本
          </button>
        </div>
        <p>自动保存最新修改。每套方案另保留最近 12 个历史版本。</p>
        {active.versions.map((v) => (
          <div className="history-row" key={v.id}>
            <div>
              <b>{v.title}</b>
              <small>
                {date(v.time)} · {v.plan.items.length} 件物品 · {money(estimate(v.plan).total)}
              </small>
            </div>
            <button
              onClick={() => {
                const entry = {
                  ...active,
                  plan: { ...v.plan, name: active.plan.name },
                  updated: Date.now(),
                  versions: [
                    { plan: active.plan, title: '恢复前的方案', id: crypto.randomUUID(), time: Date.now() },
                    ...active.versions,
                  ].slice(0, 12),
                }
                if (store(entry, '版本已恢复，旧设计已保留')) resume(entry)
              }}
            >
              <Undo2 />
              恢复
            </button>
          </div>
        ))}
      </div>
    )
  }
  if (mode === 'compare' && left && right) {
    const a = library[left],
      b = library[right],
      diff = estimate(b.plan).total - estimate(a.plan).total
    return (
      <div className="manage">
        <div className="compare-view">
          {[a, b].map((e, i) => {
            const p = e.plan,
              c = estimate(p)
            return (
              <div key={i}>
                <select
                  aria-label={i ? '方案 B' : '方案 A'}
                  value={e.id}
                  onChange={(ev) => (i ? R : L)(ev.target.value)}
                >
                  {visible.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.id === (i ? left : right)}>
                      {s.plan.name} · {s.title}
                    </option>
                  ))}
                </select>
                <div className="compare-plan">
                  <Blueprint plan={p} />
                </div>
                <strong>{money(c.total)}</strong>
                {Object.entries({
                  计价面积: area(p).toFixed(1) + ' m²',
                  硬装与其他: money(c.hard),
                  家具与设备: money(c.soft),
                  智能点位: p.items.filter((i) => smart.includes(i.kind)).length,
                  待报价: c.unpriced + ' 件',
                }).map(([k, v]) => (
                  <div key={k} className="summary-row">
                    <span>{k}</span>
                    <b>{v}</b>
                  </div>
                ))}
                <button className="ed-border" onClick={() => resume(e)}>
                  打开方案
                  <ArrowRight />
                </button>
              </div>
            )
          })}
        </div>
        <p className="compare-hint">
          {diff
            ? '方案 B 比 A ' + (diff > 0 ? '多' : '少') + money(Math.abs(diff))
            : '两份方案已报价的部分总额相同'}
          。未报价物品不计入差额。
        </p>
      </div>
    )
  }
  const shown = entries.filter(
    (e) => !!e.archived === archive && (e.plan.name + ' ' + e.title).includes(query.trim()),
  )
  return (
    <div className="manage">
      <div className="library-actions">
        <button className={'txt ' + (!archive ? 'selected' : '')} onClick={() => showArchive(false)}>
          我的项目 ({new Set(visible.map((e) => e.group)).size})
        </button>
        <button className={'txt ' + (archive ? 'selected' : '')} onClick={() => showArchive(true)}>
          <Archive />
          已归档
        </button>
        <button className="txt" disabled={visible.length < 2} onClick={() => open('compare')}>
          <GitCompareArrows />
          方案对比
        </button>
      </div>
      <input placeholder="搜索项目或方案" value={query} onChange={(e) => search(e.target.value)} />
      {!shown.length && (
        <p>
          {archive
            ? '这里会保留归档的方案，随时可以恢复。'
            : query
              ? '没有匹配的项目。'
              : '还没有项目。先从户型图或样板房开始。'}
        </p>
      )}
      {Array.from(new Set(shown.map((e) => e.group))).map((group) => (
        <section className="project-section" key={group}>
          <h3>{shown.find((e) => e.group === group)?.plan.name}</h3>
          {shown
            .filter((e) => e.group === group)
            .map((e) => (
              <div className="project-row" key={e.id}>
                <button
                  className="project-link"
                  onClick={() => {
                    if (archive) {
                      if (store({ ...e, archived: false }, '已恢复方案')) showArchive(false)
                    } else resume(e)
                  }}
                >
                  <Blueprint plan={e.plan} />
                  <div>
                    <b>{e.title}</b>
                    <small>
                      {date(e.updated)} · {count(e.plan)} 个区域 · {money(estimate(e.plan).total)}
                    </small>
                  </div>
                </button>
                <button
                  title={archive ? '恢复归档' : '归档方案'}
                  disabled={e.id === active?.id && !archive}
                  onClick={() =>
                    store({ ...e, archived: !archive }, archive ? '已恢复方案' : '已归档，可随时恢复')
                  }
                >
                  {archive ? <Undo2 /> : <Archive />}
                </button>
              </div>
            ))}
        </section>
      ))}
      <button className="ed-primary" onClick={() => open('')}>
        <ArrowLeft />
        返回
      </button>
    </div>
  )
}
