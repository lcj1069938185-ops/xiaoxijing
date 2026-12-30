import { useMemo, useRef, type ChangeEvent } from 'react'
import type { Design } from './design'
import { estimate, extent, money } from './design'
import { billable } from './geometry'
import { Download, Plus, Power, Trash2, Upload, Wand2 } from 'lucide-react'

export interface CostLine {
  id: string
  name: string
  qty: number
  unit: string
  rate: number
  source: string
  date: string
}

export interface CostPlan {
  lines: CostLine[]
  reserve: number
  enabled: boolean
}

type WithPlan = Design & { costPlan?: CostPlan }

const CSS = `
.cp-root{width:100%;box-sizing:border-box;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;font-size:13px;line-height:1.4}
.cp-root *,.cp-root *::before,.cp-root *::after{box-sizing:border-box}
.cp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.cp-title{font-size:15px;font-weight:600}
.cp-sub{color:var(--sub);font-size:12px;margin-top:2px}
.cp-toggle{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--line);background:var(--soft);color:var(--sub);font-size:12px;cursor:pointer;white-space:nowrap}
.cp-toggle.on{background:var(--pale);color:var(--ink);font-weight:600}
.cp-note{color:var(--sub);font-size:12px;background:var(--soft);border-radius:8px;padding:8px 10px;margin:10px 0}
.cp-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px solid var(--line)}
.cp-total{font-weight:700;font-size:14px;white-space:nowrap}
.cp-line{border:1px solid var(--line);border-radius:9px;padding:8px;margin-top:8px;background:var(--soft)}
.cp-row{display:flex;gap:6px;align-items:flex-start}
.cp-pair{display:flex;gap:6px;margin-top:6px}
.cp-fld{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px}
.cp-fld label{font-size:11px;color:var(--sub)}
.cp-input{width:100%;height:28px;border:1px solid var(--line);border-radius:6px;padding:0 7px;background:var(--panel);color:var(--ink);font-size:12px;outline:none}
.cp-input:focus{border-color:var(--pale)}
.cp-amount{font-weight:600;height:28px;display:flex;align-items:center;white-space:nowrap}
.cp-del{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:0 0 auto;margin-top:18px;border-radius:6px;border:1px solid var(--line);background:var(--panel);color:var(--sub);cursor:pointer}
.cp-del:hover{color:var(--ink)}
.cp-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
`

function num(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (v == null) return 0
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function today(): string {
  const d = new Date()
  const p2 = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
}

let seq = 0
function uid(): string {
  return 'cp-' + Date.now().toString(36) + '-' + (++seq).toString(36)
}

function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++ } else inQ = false
      } else cur += c
    } else if (c === '"') inQ = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cur); cur = ''
      if (row.some(x => x !== '')) rows.push(row)
      row = []
    } else cur += c
  }
  row.push(cur)
  if (row.some(x => x !== '')) rows.push(row)
  return rows
}

function safeCell(v: string | number): string {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return s
}

function csvCell(v: string | number): string {
  const s = safeCell(v)
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

function download(name: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function extras(p: Design): number {
  const plan = (p as WithPlan).costPlan
  if (!plan || !plan.enabled) return 0
  const lines = (plan.lines ?? []).reduce((s, l) => s + num(l.qty) * num(l.rate), 0)
  return lines * (1 + num(plan.reserve))
}

function billableArea(p: Design): number {
  return p.rooms.reduce((s, r) => s + (billable(p, r.name) ? r.w * r.d : 0), 0)
}

const IB = { display: 'inline-flex', alignItems: 'center', gap: 4 } as const

export default function CostPlanner({ p, change }: { p: Design; change: (p: Design) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const raw = (p as WithPlan).costPlan
  const plan: CostPlan = raw
    ? { lines: raw.lines ?? [], reserve: raw.reserve ?? 0.05, enabled: !!raw.enabled }
    : { lines: [], reserve: 0.05, enabled: false }

  const area = round2(billableArea(p))
  const linesTotal = plan.lines.reduce((s, l) => s + num(l.qty) * num(l.rate), 0)
  const reserveAmt = linesTotal * num(plan.reserve)
  const total = linesTotal + reserveAmt
  const est = useMemo(() => estimate(p), [p])

  const setPlan = (np: CostPlan) => change({ ...p, costPlan: np } as Design)
  const upd = (id: string, patch: Partial<CostLine>) =>
    setPlan({ ...plan, lines: plan.lines.map(l => (l.id === id ? { ...l, ...patch } : l)) })
  const del = (id: string) => setPlan({ ...plan, lines: plan.lines.filter(l => l.id !== id) })

  const addLine = () =>
    setPlan({ ...plan, lines: [...plan.lines, { id: uid(), name: '', qty: 1, unit: '项', rate: 0, source: '', date: today() }] })

  const generate = () => {
    const defs: Array<[string, string, number]> = [
      ['拆除工程', 'm²', area],
      ['水电改造', 'm²', area],
      ['吊顶工程', 'm²', area],
      ['防水工程', 'm²', area],
      ['墙面粉刷', 'm²', area],
      ['地面铺贴', 'm²', area],
      ['垃圾清运', '项', 1],
      ['安装人工', '工日', 1],
    ]
    setPlan({
      ...plan,
      enabled: true,
      lines: [...plan.lines, ...defs.map(([name, unit, qty]) => ({ id: uid(), name, qty, unit, rate: 0, source: '', date: today() }))],
    })
  }

  const onImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const r = new FileReader()
    r.onload = () => {
      const rows = parseCsv(String(r.result ?? ''))
      if (!rows.length) return
      const header = rows[0].map(x => x.trim())
      const headerKeys = new Set(header.map(x => x.toLowerCase()))
      const KNOWN = ['name', '名称', 'qty', '数量', 'unit', '单位', 'rate', '单价', 'source', '来源', 'date', '日期']
      const hasHeader = KNOWN.some(k => headerKeys.has(k.toLowerCase()))
      const col = (...names: string[]) => {
        for (const n of names) { const i = header.indexOf(n); if (i >= 0) return i }
        return -1
      }
      const iName = col('name', '名称', '项目')
      const iQty = col('qty', 'quantity', '数量')
      const iUnit = col('unit', '单位')
      const iRate = col('rate', 'price', '单价')
      const iSource = col('source', '来源')
      const iDate = col('date', '日期')
      const got = (row: string[], i: number) => (i >= 0 && row[i] != null ? row[i].trim() : '')
      const imported: CostLine[] = []
      for (let k = hasHeader ? 1 : 0; k < rows.length; k++) {
        const row = rows[k]; if(header[0]==='分类' && !['工程量','未启用'].includes(row[0]))continue
        const name = got(row, iName >= 0 ? iName : 0)
        if (!name) continue
        imported.push({
          id: uid(),
          name,
          qty: num(iQty >= 0 ? row[iQty] : row[1]),
          unit: (iUnit >= 0 ? got(row, iUnit) : got(row, 2)) || '项',
          rate: num(iRate >= 0 ? row[iRate] : row[3]),
          source: iSource >= 0 ? got(row, iSource) : got(row, 4),
          date: (iDate >= 0 ? got(row, iDate) : got(row, 5)) || today(),
        })
      }
      if (imported.length) setPlan({ ...plan,enabled:true, lines: [...plan.lines, ...imported] })
    }
    r.readAsText(file, 'utf-8')
  }

  const doExport = () => {
    const head = ['分类', '名称', '房间', '数量', '单位', '规格', '单价', '金额', '来源', '日期']
    const rows: Array<Array<string | number>> = [head]
    for(const row of est.rows) rows.push(['硬装',row.name,row.room,row.qty,'m²','',row.rate,row.amount,'',''])
    if(p.rates.extra)rows.push(['其他','施工、运输及其他费用','',1,'项','',p.rates.extra,p.rates.extra,'',''])
    for (const it of p.items) {
      if(!billable(p,it.room))continue
      const [w, d] = extent(it)
      rows.push(['采购', it.name, it.room, 1, '件', `${round1(w)}×${round1(d)}m`, it.price ?? '待报价', it.price ?? '待报价', it.source ?? '', it.at ?? ''])
    }
    for (const l of plan.lines) {
      rows.push([plan.enabled?'工程量':'未启用', l.name, '', num(l.qty), l.unit, '', num(l.rate), round2(num(l.qty) * num(l.rate)), l.source, l.date])
    }
    const sum = (cat: string, name: string, amount: number): Array<string | number> =>
      [cat, name, '', '', '', '', '', round2(amount), '', '']
    rows.push(sum('合计', '新增工程小计', plan.enabled?linesTotal:0))
    rows.push(sum('合计', '预备金', plan.enabled?reserveAmt:0))
    rows.push(sum('合计', '新增工程合计', plan.enabled?total:0))
    rows.push(sum('合计', '物料报价（软装）', est.soft))
    rows.push(sum('合计', '基础硬装与其他费用', est.hard-extras(p)))
    rows.push(sum('合计', '报价总计', est.total))
    const csv = '\uFEFF' + rows.map(r => r.map(x => csvCell(x)).join(',')).join('\r\n')
    download(`报价-${p.name || '设计'}.csv`, csv)
  }

  return (
    <div className="cp-root">
      <style>{CSS}</style>
      <div className="cp-head">
        <div>
          <div className="cp-title">工程报价</div>
          <div className="cp-sub">计价面积 {area} m² · 独立于物料报价</div>
        </div>
        <button
          type="button"
          className={`cp-toggle${plan.enabled ? ' on' : ''}`}
          aria-pressed={plan.enabled}
          onClick={() => setPlan({ ...plan, enabled: !plan.enabled })}
        >
          <Power size={13} /> {plan.enabled ? '已启用' : '未启用'}
        </button>
      </div>

      {!plan.enabled && (
        <div className="cp-note">报价未启用：新增工程与预备金暂不计入总价。点击右上角开启。</div>
      )}

      <div className="cp-btns">
        <button type="button" className="ed-primary" style={IB} onClick={generate}>
          <Wand2 size={14} /> 一键生成基础清单
        </button>
        <button type="button" className="ed-border" style={IB} onClick={addLine}>
          <Plus size={14} /> 自定义项目
        </button>
        <button type="button" className="ed-border" style={IB} onClick={() => fileRef.current?.click()}>
          <Upload size={14} /> 导入
        </button>
        <button type="button" className="ed-border" style={IB} onClick={doExport}>
          <Download size={14} /> 导出
        </button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={onImport} />
      </div>

      <div className="cp-line" style={{ marginTop: 10 }}>
        <div className="cp-row">
          <div className="cp-fld" style={{ maxWidth: 130 }}>
            <label>预备金比例（%）</label>
            <input
              className="cp-input"
              type="number"
              min={0}
              step="any"
              value={round2(num(plan.reserve) * 100)}
              onChange={e => setPlan({ ...plan, reserve: num(e.target.value) / 100 })}
            />
          </div>
          <div className="cp-fld">
            <label>预备金金额</label>
            <div className="cp-amount">{money(reserveAmt)}</div>
          </div>
        </div>
        <div className="cp-sub" style={{ marginTop: 4 }}>预备金 = 新增项目合计 × 比例，仅基于新增工程。</div>
      </div>

      {plan.lines.length === 0 && (
        <div className="cp-note">
          还没有分项。可点击“一键生成基础清单”按计价面积填写数量，单价默认 0（待报价），也可“自定义项目”。
        </div>
      )}

      {plan.lines.map(l => {
        const amt = round2(num(l.qty) * num(l.rate))
        return (
          <div className="cp-line" key={l.id}>
            <div className="cp-row">
              <div className="cp-fld">
                <label>项目名称</label>
                <input
                  className="cp-input"
                  value={l.name}
                  placeholder="如：水电改造"
                  onChange={e => upd(l.id, { name: e.target.value })}
                />
              </div>
              <button type="button" className="cp-del" title="删除" onClick={() => del(l.id)}>
                <Trash2 size={14} />
              </button>
            </div>
            <div className="cp-pair">
              <div className="cp-fld">
                <label>数量</label>
                <input
                  className="cp-input"
                  type="number"
                  min={0}
                  step="any"
                  value={l.qty}
                  onChange={e => upd(l.id, { qty: num(e.target.value) })}
                />
              </div>
              <div className="cp-fld">
                <label>单位</label>
                <input
                  className="cp-input"
                  value={l.unit}
                  onChange={e => upd(l.id, { unit: e.target.value })}
                />
              </div>
            </div>
            <div className="cp-pair">
              <div className="cp-fld">
                <label>单价（元）</label>
                <input
                  className="cp-input"
                  type="number"
                  min={0}
                  step="any"
                  value={l.rate}
                  placeholder="0=待报价"
                  onChange={e => upd(l.id, { rate: num(e.target.value) })}
                />
              </div>
              <div className="cp-fld">
                <label>金额</label>
                <div className="cp-amount">{num(l.rate) > 0 ? money(amt) : '待报价'}</div>
              </div>
            </div>
            <div className="cp-pair">
              <div className="cp-fld">
                <label>来源</label>
                <input
                  className="cp-input"
                  value={l.source}
                  placeholder="供应商/渠道"
                  onChange={e => upd(l.id, { source: e.target.value })}
                />
              </div>
              <div className="cp-fld">
                <label>日期</label>
                <input
                  className="cp-input"
                  type="date"
                  value={l.date}
                  onChange={e => upd(l.id, { date: e.target.value })}
                />
              </div>
            </div>
          </div>
        )
      })}

      <div className="cp-bar" style={{ marginTop: 10 }}>
        <span className="cp-sub">新增工程（含预备金）</span>
        <span className="cp-total">{money(total)}</span>
      </div>
      <div className="cp-bar" style={{ borderTop: 'none', paddingTop: 2 }}>
        <span className="cp-sub">含物料报价总计</span>
        <span className="cp-total">{money(est.total)}</span>
      </div>
      {est.unpriced > 0 && <div className="cp-sub">物料待询价 {est.unpriced} 项（不计入合计）。</div>}
    </div>
  )
}
