import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Loader2, RotateCcw, Send, Wand2, X } from 'lucide-react'
import type { Design, Piece, Product } from './design'
import { clash, estimate, extent, fits, money } from './design'
import { billable } from './geometry'

type Mode = 'whole' | 'local'
type Finish = { floor: string; paint: string }
type Draft = { title: string; plan: Design }
type Stage = 'idle' | 'sending' | 'done' | 'error'
type Candidate = { key: string; title: string; reason: string; plan: Design; ok: boolean; bad: string[]; notes: string[]; cost: number; delta: number; unpriced: number }

const FLOORS = ['oak', 'walnut', 'tile', 'stone'] as const
const PAINTS = ['white', 'sage', 'sand', 'blue'] as const
const FLOOR_CN: Record<string, string> = { oak: '橡木', walnut: '胡桃木', tile: '瓷砖', stone: '石材' }
const PAINT_CN: Record<string, string> = { white: '白色', sage: '鼠尾草绿', sand: '沙色', blue: '雾蓝' }
const has = (list: readonly string[], v: unknown): v is string => typeof v === 'string' && list.includes(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const r3 = (n: number) => Math.round(n * 1000) / 1000
const normAngle = (a: number) => { const n = ((a % 360) + 360) % 360; return r3(n > 359.9995 ? 0 : n) }
const costOf = (d: Design) => estimate(d).total

function review(p: Design, library: Product[], mode: Mode, target: string, raw: unknown, idx: number): Candidate {
  const baseCost = costOf(p)
  const bad: string[] = []
  const notes: string[] = []
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const title = typeof o.title === 'string' && o.title.trim() ? o.title.trim() : `方案 ${idx + 1}`
  const reason = typeof o.reason === 'string' ? o.reason.trim() : ''
  const rawRooms = Array.isArray(o.rooms) ? (o.rooms as unknown[]) : null
  if (!rawRooms) bad.push('返回数据缺少 rooms')
  const byName = new Map<string, Record<string, unknown>>()
  const inPlan = new Set(p.rooms.map(r => r.name))
  for (const rr of rawRooms ?? []) {
    if (!rr || typeof rr !== 'object') continue
    const m = rr as Record<string, unknown>
    if (typeof m.name !== 'string' || !inPlan.has(m.name)) { notes.push('忽略不存在的房间'); continue }
    if (byName.has(m.name)) { notes.push(`忽略重复房间 ${m.name}`); continue }
    byName.set(m.name, m)
  }
  const targets = p.rooms.filter(r=>billable(p,r.name)&&(mode==='whole'||r.name===target))
  if (mode === 'local' && targets.length === 0) bad.push('未找到要修改的房间')
  if (rawRooms) {
    if (mode === 'whole') { for (const r of p.rooms) if (billable(p,r.name)&&!byName.has(r.name)) notes.push(`保留未调整的房间 ${r.name}`) }
    else if (targets.length && !byName.has(target)) bad.push(`缺少目标房间 ${target}`)
    if (mode === 'local') { for (const n of byName.keys()) if (n !== target) notes.push(`局部模式忽略其他房间 ${n}`) }
  }
  const lib = new Map(library.map(pr => [pr.sku, pr]))
  const kept = p.items.filter(it => (mode === 'local' && it.room !== target) || it.entityId != null || !byName.has(it.room) || !billable(p,it.room))
  const placed: Piece[] = []
  const finishes: Record<string, Finish> = { ...p.finishes }
  const pick = (room: string, label: string, v: unknown, allowed: readonly string[], cur: string) => {
    if (has(allowed, v)) return v
    notes.push(`${room}的${label}不合法，沿用原值`)
    return cur
  }
  for (const c of targets) {
    const rr = byName.get(c.name)
    if (!rr || !billable(p,c.name)) continue
    const old = p.finishes[c.name]
    finishes[c.name] = {
      floor: pick(c.name, '地板', rr.floor, FLOORS, old?.floor ?? 'oak'),
      paint: pick(c.name, '墙漆', rr.paint, PAINTS, old?.paint ?? 'white'),
    }
    if (!Array.isArray(rr.placements)) { notes.push(`${c.name}缺少摆放数据`); continue }
    const localPlaced: Piece[] = []
    for (const rp of rr.placements as unknown[]) {
      if (!rp || typeof rp !== 'object') { notes.push(`${c.name}过滤无效摆放项`); continue }
      const q = rp as Record<string, unknown>
      const prod = typeof q.sku === 'string' ? lib.get(q.sku) : undefined
      if (!prod) { notes.push(`${c.name}过滤未知产品 ${typeof q.sku === 'string' ? q.sku : '?'}`); continue }
      if (!isNum(q.x) || !isNum(q.z)) { notes.push(`${c.name}过滤坐标不合法的 ${prod.name}`); continue }
      const ang = q.angle === undefined ? 0 : isNum(q.angle) ? normAngle(q.angle) : NaN
      if (![0,90,180,270].includes(ang)) { notes.push(`${c.name}过滤角度不合法的 ${prod.name}`); continue }
      const piece: Piece = { ...prod, x: r3(c.x + q.x), z: r3(c.z + q.z), room: c.name, angle: ang }
      const [ew, ed] = extent(piece)
      if (ew > c.w + 1e-6 || ed > c.d + 1e-6) { notes.push(`${c.name}过滤尺寸超限的 ${prod.name}`); continue }
      if (!fits(piece,c)) { notes.push(`${c.name}过滤无法放入的 ${prod.name}`); continue }
      if (kept.some(k => k.room === c.name && clash(piece,[k])) || localPlaced.some(k => clash(piece,[k]))) { notes.push(`${c.name}过滤碰撞的 ${prod.name}`); continue }
      localPlaced.push(piece)
    }
    if(!localPlaced.length)kept.push(...p.items.filter(i=>i.room===c.name&&!i.entityId))
    placed.push(...localPlaced)
  }
  const items = [...kept, ...placed]
  const plan: Design = { ...p, name:p.name, finishes, items }
  const hadFree = targets.some(c => p.items.some(i => i.room === c.name && i.entityId == null))
  if (placed.length === 0) bad.push('生成结果没有有效的家具摆放')
  if (items.length === 0) bad.push('生成结果为空')
  const e = estimate(plan)
  const cost = costOf(plan)
  return { key: `v${idx}`, title, reason, plan, ok: bad.length === 0, bad, notes: [...new Set(notes)], cost, delta: cost - baseCost, unpriced: e.unpriced }
}

function Diff({ base, plan, mode, target }: { base: Design; plan: Design; mode: Mode; target: string }) {
  const names = mode === 'whole' ? base.rooms.map(r => r.name) : [target]
  return (
    <div className="vr-diff">
      {names.map(n => {
        const b = base.finishes[n]; const a = plan.finishes[n]
        const ch: string[] = []
        if ((b?.floor ?? '') !== (a?.floor ?? '')) ch.push(`地板 ${FLOOR_CN[b?.floor ?? ''] ?? '无'}→${FLOOR_CN[a?.floor ?? ''] ?? '无'}`)
        if ((b?.paint ?? '') !== (a?.paint ?? '')) ch.push(`墙漆 ${PAINT_CN[b?.paint ?? ''] ?? '无'}→${PAINT_CN[a?.paint ?? ''] ?? '无'}`)
        const bi = base.items.filter(i => i.room === n).length
        const ai = plan.items.filter(i => i.room === n).length
        return <div key={n}>· {n}：家具 {bi === ai ? ai : `${bi}→${ai}`} 件{ch.length ? `，${ch.join('，')}` : '，风格不变'}{billable(plan, n) ? '' : '（不计价）'}</div>
      })}
    </div>
  )
}

const CSS = `
.vr{width:100%;max-width:100%;font-size:13px;line-height:1.5;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box}
.vr *{box-sizing:border-box}
.vr-head{display:flex;align-items:center;gap:6px}
.vr-spin{animation:vr-spin 1s linear infinite}
@keyframes vr-spin{to{transform:rotate(360deg)}}
.vr-lbl,.vr-hint{font-size:12px;color:var(--sub)}
.vr-ta{width:100%;min-height:64px;resize:vertical;border:1px solid var(--line);border-radius:6px;background:var(--soft);color:var(--ink);padding:6px 8px;font:inherit}
.vr-sel{width:100%;border:1px solid var(--line);border-radius:6px;background:var(--soft);color:var(--ink);padding:5px 6px;font:inherit}
.vr-ta:focus,.vr-sel:focus{outline:2px solid var(--tint)}
.vr-row{display:flex;gap:6px}
.vr-mode,.vr-btn{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:30px;border-radius:6px;font:inherit;cursor:pointer}
.vr-btn:disabled,.vr-mode:disabled{opacity:.5;cursor:not-allowed}
.vr-doc{font-size:12px;color:var(--sub);background:var(--pale);border-radius:6px;padding:4px 8px}
.vr-doc summary{cursor:pointer}
.vr-doc code{font-family:ui-monospace,monospace;font-size:11px}
.vr-warn,.vr-err,.vr-ok{display:flex;align-items:flex-start;gap:5px;font-size:12px;border-radius:6px;padding:5px 7px;background:var(--pale)}
.vr-warn{color:#b54708;background:#fffaeb}.vr-err{color:#b42318;background:#fef3f2}.vr-ok{color:#087443;background:#ecfdf3}
.vr-res{display:flex;flex-direction:column;gap:6px}
.vr-card{border:1px solid var(--line);border-radius:8px;padding:7px 8px;background:var(--soft);cursor:pointer;display:flex;flex-direction:column;gap:4px}
.vr-card:focus-visible{outline:2px solid var(--tint)}
.vr-on{border-color:var(--tint);background:var(--pale)}
.vr-off{opacity:.55;cursor:not-allowed}
.vr-ct{display:flex;align-items:center;gap:6px}
.vr-badge{flex:none;font-size:11px;padding:1px 5px;border-radius:99px;background:var(--tint)}
.vr-off .vr-badge{background:var(--line)}
.vr-rs,.vr-diff{font-size:12px;color:var(--sub)}
.vr-diff{display:flex;flex-direction:column;gap:1px}
.vr-meta{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px}
.vr-up{color:#b42318}.vr-dn{color:#087443}
.vr-notes{font-size:11px;color:var(--sub);overflow-wrap:anywhere}
`

export default function Variants({ p, library, accept }: { p: Design; library: Product[]; accept: (drafts: Draft[]) => void }) {
  const [brief, setBrief] = useState('')
  const [mode, setMode] = useState<Mode>('whole')
  const [target, setTarget] = useState('')
  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState('')
  const [cands, setCands] = useState<Candidate[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [saved, setSaved] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  const seq = useRef(0)
  useEffect(() => () => { ctrl.current?.abort() }, [])

  const roomNames = p.rooms.map(r => r.name)
  const targetName = roomNames.includes(target) ? target : roomNames[0] ?? ''
  const baseIssue = !p.rooms.length ? '当前方案没有房间，无法生成' : !library.length ? '产品库为空，无法校验家具' : ''
  const briefOk = brief.trim().length >= 2
  const sending = stage === 'sending'
  const canSend = !baseIssue && briefOk && !sending && (mode === 'whole' || !!targetName)

  const reset = () => {
    seq.current += 1
    ctrl.current?.abort()
    ctrl.current = null
    setStage('idle'); setError(''); setCands([]); setPicked([])
  }
  const switchMode = (m: Mode) => { if (m !== mode && !sending) { reset(); setMode(m) } }
  const switchTarget = (v: string) => { if (!sending) { reset(); setTarget(v) } }

  const buildBody = () => {
    const rooms = mode === 'whole' ? p.rooms : p.rooms.filter(r => r.name === targetName)
    return {
      brief: brief.trim(),
      mode,
      rooms: rooms.filter(r=>billable(p,r.name)).map(r => ({ name: r.name, w: r.w, d: r.d, openings:(p.openings||[]).filter(o=>o.room===r.name).map(o=>({kind:o.kind,w:o.w,x:r3(o.x-r.x),z:r3(o.z-r.z)})), items: p.items.filter(i => i.room === r.name).map(i => ({ sku: i.sku, x: r3(i.x - r.x), z: r3(i.z - r.z) })) })),
      products: library.map(pr => ({ sku: pr.sku, name: pr.name, w: pr.w, d: pr.d, price: pr.price })),
      budget: p.budget,
    }
  }

  const send = async () => {
    if (!canSend) return
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    const id = ++seq.current
    const snap = { p, library, mode, targetName }
    setStage('sending'); setError(''); setSaved(''); setCands([]); setPicked([])
    try {
      const res = await fetch('/api/workflow/variants', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: c.signal,
        body: JSON.stringify({ text: JSON.stringify(buildBody()) }),
      })
      if (!res.ok) throw new Error(`服务返回 ${res.status}`)
      let data: unknown
      try { data = await res.json() } catch { throw new Error('返回内容不是有效 JSON') }
      if (id !== seq.current || c.signal.aborted) return
      const list = data && typeof data === 'object' ? (data as { variants?: unknown }).variants : undefined
      if (!Array.isArray(list) || list.length === 0) throw new Error('服务未返回任何方案')
      const reviewed = list.slice(0, 4).map((rv, i) => review(snap.p, snap.library, snap.mode, snap.targetName, rv, i))
      setCands(reviewed)
      setPicked(reviewed.filter(x => x.ok).slice(0, 1).map(x => x.key))
      setStage('done')
    } catch (err) {
      if (id !== seq.current || c.signal.aborted) return
      setCands([]); setPicked([]); setStage('error')
      setError(err instanceof Error ? err.message : '请求失败')
    } finally {
      if (ctrl.current === c) ctrl.current = null
    }
  }

  const toggle = (c: Candidate) => {
    if (!c.ok || sending) return
    setPicked(ks => (ks.includes(c.key) ? ks.filter(k => k !== c.key) : [...ks, c.key]))
  }

  const save = () => {
    const chosen = cands.filter(c => c.ok && picked.includes(c.key))
    if (!chosen.length) return
    try {
      accept(chosen.map(c => ({ title: c.title, plan: c.plan })))
      setSaved(`已另存 ${chosen.length} 个方案：${chosen.map(c => c.title).join('、')}`)
      setStage('idle'); setCands([]); setPicked([]); setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '另存失败')
      setStage('error')
    }
  }

  return (
    <div className="vr">
      <style>{CSS}</style>
      <div className="vr-head">
        <Wand2 size={16} /><b>多方案生成与局部修改</b>
        {sending && <Loader2 size={15} className="vr-spin" />}
      </div>
      {saved && <div className="vr-ok"><Check size={14} /><span>{saved}</span></div>}
      <label className="vr-lbl" htmlFor="vr-brief">装修要求</label>
      <textarea id="vr-brief" className="vr-ta" rows={3} maxLength={600} value={brief} disabled={sending} placeholder="例如：三居室做原木风，客厅留出儿童活动区，预算内优先换沙发和餐桌" onChange={e => setBrief(e.target.value)} />
      <div className="vr-row">
        <div className="ed-pair" style={{ flex: 1 }}>
          <button type="button" className={mode === 'whole' ? 'ed-primary vr-mode' : 'ed-border vr-mode'} disabled={sending} onClick={() => switchMode('whole')}>全屋三套方案</button>
          <button type="button" className={mode === 'local' ? 'ed-primary vr-mode' : 'ed-border vr-mode'} disabled={sending} onClick={() => switchMode('local')}>局部修改</button>
        </div>
      </div>
      {mode === 'local' && (
        <select className="vr-sel" aria-label="选择要修改的房间" value={targetName} disabled={sending || !roomNames.length} onChange={e => switchTarget(e.target.value)}>
          {p.rooms.map(r => <option key={r.name} value={r.name}>{r.name}（{r.w}×{r.d}m）</option>)}
        </select>
      )}
      <details className="vr-doc">
        <summary>发送说明</summary>
        <p style={{ margin: '4px 0 0' }}>将向本机配置的 GPT-6.3 Astra 网关发送：装修要求、模式（{mode === 'whole' ? '全屋' : `局部：${targetName || '未选择'}`}）、{mode === 'whole' ? '全部房间' : '所选房间'}的宽深及现有家具相对房间左上角的 sku/x/z 坐标、产品目录（sku/名称/宽深/价格）和预算。不发送图片或账号信息。返回方案先在本机按产品库校验尺寸、碰撞与参数，禁用无效项，只有点击“另存所选”才会写入方案。</p>
      </details>
      {baseIssue && <div className="vr-warn"><AlertTriangle size={14} /><span>{baseIssue}</span></div>}
      {!baseIssue && !briefOk && <div className="vr-hint">请至少输入 2 个字的装修要求。</div>}
      <div className="vr-row">
        {sending ? (
          <button type="button" className="ed-border vr-btn" onClick={reset}><X size={14} />取消发送</button>
        ) : (
          <button type="button" className="ed-primary vr-btn" disabled={!canSend} onClick={() => void send()}><Send size={14} />{stage === 'error' ? '重试' : stage === 'done' ? '重新生成' : '生成方案'}</button>
        )}
        {(stage === 'done' || stage === 'error') && (
          <button type="button" className="ed-border vr-btn" onClick={reset}><RotateCcw size={14} />清空结果</button>
        )}
      </div>
      {stage === 'error' && <div className="vr-err" role="alert"><AlertTriangle size={14} /><span>{error}（未保存任何内容，可调整要求后重试）</span></div>}
      {stage === 'done' && (
        <div className="vr-res">
          {!cands.some(c => c.ok) && <div className="vr-err" role="alert"><AlertTriangle size={14} /><span>返回的方案均未通过校验，已全部禁用。</span></div>}
          {cands.some(c => c.ok) && <div className="vr-hint">点击卡片选择（可多选）；绑定物品（entityId）始终原位保留，局部修改不影响其他房间。</div>}
          {cands.map(c => {
            const on = picked.includes(c.key)
            const over = p.budget > 0 && c.cost > p.budget
            return (
              <div key={c.key} className={'vr-card' + (c.ok ? '' : ' vr-off') + (on ? ' vr-on' : '')} role="checkbox" aria-checked={on} aria-disabled={!c.ok} tabIndex={c.ok ? 0 : -1}
                onClick={() => toggle(c)} onKeyDown={e => { if (c.ok && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); toggle(c) } }}>
                <div className="vr-ct"><span className="vr-badge">{!c.ok ? '无效' : on ? '已选' : '可选'}</span><b>{c.title}</b></div>
                {c.reason && <div className="vr-rs">{c.reason}</div>}
                <div className="vr-meta">
                  <span>估价 {money(c.cost)}</span>
                  <span className={c.delta > 0 ? 'vr-up' : c.delta < 0 ? 'vr-dn' : ''}>{c.delta === 0 ? '与原方案持平' : `较原方案 ${c.delta > 0 ? '+' : '-'}${money(Math.abs(c.delta))}`}</span>
                  {p.budget > 0 && <span className={over ? 'vr-up' : ''}>{over ? `超预算 ${money(c.cost - p.budget)}` : '预算内'}</span>}
                  {c.unpriced > 0 && <span className="vr-up">含未定价项</span>}
                </div>
                {c.ok && <Diff base={p} plan={c.plan} mode={mode} target={targetName} />}
                {c.notes.length > 0 && <div className="vr-notes">校验记录 {c.notes.length} 条：{c.notes.slice(0, 2).join('；')}{c.notes.length > 2 ? ' …' : ''}</div>}
                {c.bad.length > 0 && <div className="vr-notes vr-up">不可用：{c.bad.join('；')}</div>}
              </div>
            )
          })}
          <div className="vr-row">
            <button type="button" className="ed-primary vr-btn" disabled={!picked.length} onClick={save}><Check size={14} />另存所选（{picked.length}）</button>
          </div>
        </div>
      )}
    </div>
  )
}
