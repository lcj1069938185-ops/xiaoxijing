import { useMemo, useRef, useState } from 'react';
import type { Product } from './design';
import { money } from './design';
import { Search, Star, Plus, Pencil, Trash2, History, Download, Upload } from 'lucide-react';

const SKU_RE = /^user-[a-z0-9][a-z0-9_-]{0,47}$/i;
const BAD = /(https?:|www\.|javascript:|data:|vbscript:|<|>|\/\/)/i;
const COLOR = /^#[0-9a-f]{6}$/i;
const MAX_PRICE = 10000000;

const txt = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return s.length > 0 && s.length <= max && !BAD.test(s) ? s : null;
};
const inRange = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
const dim = (v: number) => Number(v.toFixed(2));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function clean(raw: unknown): Product | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const sku = typeof r.sku === 'string' && SKU_RE.test(r.sku) ? r.sku : null;
  const name = txt(r.name, 60);
  const kind = txt(r.kind, 24);
  const w = inRange(r.w, 0.01, 8);
  const d = inRange(r.d, 0.01, 8);
  const h = inRange(r.h, 0.01, 8);
  if (!sku || !name || !kind || w === null || d === null || h === null) return null;
  const hasPrice = r.price !== null && r.price !== undefined;
  const price = hasPrice ? inRange(r.price, 0, MAX_PRICE) : null;
  if (hasPrice && price === null) return null;
  const color = typeof r.color === 'string' && COLOR.test(r.color) ? r.color : '#94a3b8';
  const history: { price: number; date: string }[] = [];
  if (Array.isArray(r.history)) {
    for (const row of r.history.slice(-60)) {
      if (!row || typeof row !== 'object') continue;
      const x = row as Record<string, unknown>;
      const p = inRange(x.price, 0, MAX_PRICE);
      if (p !== null && typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date)) history.push({ price: p, date: x.date });
    }
  }
  return { sku, name, kind, w, d, h, color, price, favorite: r.favorite === true, history };
}

const css = `
.inv-root{width:100%;max-width:360px;font-size:13px;line-height:1.5;color:var(--ink)}
.inv-top{display:flex;justify-content:space-between;align-items:baseline}
.inv-count,.inv-meta,.inv-msg,.inv-empty{color:var(--sub);font-size:12px}
.inv-note{margin:6px 0 8px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--soft);color:var(--sub);font-size:12px}
.inv-bar{display:flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--sub)}
.inv-bar input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--ink);font:inherit}
.inv-kinds{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0}
.inv-chip{padding:2px 9px;border:1px solid var(--line);border-radius:999px;background:var(--pale);color:var(--sub);font:inherit;cursor:pointer}
.inv-chip.on{border-color:currentColor;background:var(--tint);color:var(--ink)}
.inv-io{gap:6px;margin-bottom:8px}
.inv-io button{display:inline-flex;align-items:center;justify-content:center;gap:4px;width:100%}
.inv-card{margin-bottom:8px;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
.inv-head{display:flex;align-items:center;gap:6px}
.inv-dot{flex:none;width:10px;height:10px;border-radius:50%;border:1px solid var(--line)}
.inv-name{flex:1;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.inv-ico{display:inline-flex;padding:2px;border:0;background:transparent;color:var(--sub);cursor:pointer}
.inv-meta{margin-top:2px;word-break:break-all}
.inv-price{margin-top:2px;font-weight:600}
.inv-alt{margin-top:4px;padding:3px 6px;border-radius:6px;background:var(--tint);color:var(--sub);font-size:12px}
.inv-acts{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px}
.inv-acts button{display:inline-flex;align-items:center;gap:3px}
.inv-edit{display:grid;gap:4px;margin-top:6px;padding:6px;border:1px dashed var(--line);border-radius:8px}
.inv-edit input{box-sizing:border-box;width:100%;padding:3px 6px;border:1px solid var(--line);border-radius:6px;background:var(--pale);color:var(--ink);font:inherit}
.inv-hist{margin-top:6px;padding:6px;border:1px solid var(--line);border-radius:8px;background:var(--soft);color:var(--sub);font-size:12px}
.inv-row{display:flex;justify-content:space-between;gap:8px}
.inv-err,.inv-del{color:#b42318;font-size:12px}
.inv-msg{margin-top:6px}
.inv-empty{margin:8px 0}
`;

export default function Inventory({ library, save, place }: { library: Product[]; save: (items: Product[]) => void; place: (v: Product) => void }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [edit, setEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: '', kind: '', price: '' });
  const [open, setOpen] = useState<string | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of library) if (p && SKU_RE.test(p.sku)) map.set(p.sku, p);
    return [...map.values()];
  }, [library]);
  const kinds = useMemo(() => [...new Set(items.map(p => p.kind))].sort(), [items]);
  const alts = useMemo(() => {
    const out: Record<string, Product> = {};
    for (const p of items) {
      const pp = p.price;
      if (pp === null || pp <= 0) continue;
      const near = items.filter(o => {
        const op = o.price;
        return o.sku !== p.sku && op !== null && op < pp && Math.abs(o.w - p.w) <= 0.2 && Math.abs(o.d - p.d) <= 0.2;
      });
      const same = near.filter(o => o.kind === p.kind);
      const pool = (same.length ? same : near).sort((a, b) => (a.price as number) - (b.price as number));
      if (pool[0]) out[p.sku] = pool[0];
    }
    return out;
  }, [items]);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return items
      .filter(p => (kind === 'all' || p.kind === kind) && (!k || p.name.toLowerCase().includes(k) || p.kind.toLowerCase().includes(k) || p.sku.toLowerCase().includes(k)))
      .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || a.name.localeCompare(b.name, 'zh'));
  }, [items, kind, q]);

  const patch = (sku: string, fn: (p: Product) => Product) => save(items.map(p => (p.sku === sku ? fn(p) : p)));
  const startEdit = (p: Product) => {
    setEdit(p.sku);
    setDel(null);
    setOpen(null);
    setDraft({ name: p.name, kind: p.kind, price: p.price === null ? '' : String(p.price) });
  };
  const commit = (p: Product) => {
    const name = txt(draft.name, 60);
    const kd = txt(draft.kind, 24);
    if (!name || !kd) { setMsg('名称与品类不能为空，且不得包含链接或脚本字符'); return; }
    const raw = draft.price.trim();
    let price: number | null = null;
    if (raw !== '') {
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > MAX_PRICE) { setMsg('价格需为 0–10000000 之间的数字，或留空'); return; }
      price = Math.round(v * 100) / 100;
    }
    patch(p.sku, x => ({
      ...x, name, kind: kd, price,
      history: price !== null && price !== x.price ? [...(x.history ?? []), { price, date: today() }].slice(-60) : x.history,
    }));
    setEdit(null);
    setMsg('已更新商品库；已摆放的物品不会随之改变');
  };
  const doExport = () => {
    const rows = items.map(p => ({ sku: p.sku, name: p.name, kind: p.kind, w: p.w, d: p.d, h: p.h, color: p.color, price: p.price, favorite: !!p.favorite, history: p.history ?? [] }));
    const url = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inventory.json';
    a.click();
    URL.revokeObjectURL(url);
    setMsg(`已导出 ${rows.length} 件自有商品`);
  };
  const doImport = async (f: File) => {
    if (f.size > 512 * 1024) { setMsg('文件过大，上限 512KB'); return; }
    let raw: unknown;
    try { raw = JSON.parse(await f.text()); } catch { setMsg('不是合法的 JSON 文件'); return; }
    const wrapped = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as { items?: unknown }).items : null;
    const arr = Array.isArray(raw) ? raw : Array.isArray(wrapped) ? wrapped : null;
    if (!arr || arr.length > 500) { setMsg('需为商品数组（最多 500 条），且只接受 user- 开头的 SKU'); return; }
    const next = [...items];
    let bad = 0;
    let dup = 0;
    for (const row of arr) {
      const p = clean(row);
      if (!p) { bad++; continue; }
      const i = next.findIndex(x => x.sku === p.sku);
      if (i >= 0) { next[i] = p; dup++; } else next.push(p);
    }
    if (bad === arr.length) { setMsg('没有可导入的有效记录：SKU 须为 user- 开头，字段须合规，链接与脚本会被拒绝'); return; }
    save(next);
    setMsg(`导入 ${arr.length - bad} 条（${dup} 条按 SKU 合并去重），跳过 ${bad} 条无效记录`);
  };

  return (
    <div className="inv-root">
      <style>{css}</style>
      <div className="inv-top"><strong>商品库</strong><span className="inv-count">自有 {items.length} 件</span></div>
      <p className="inv-note">仅显示与管理自有商品（SKU 以 user- 开头）。更新商品库不改变已摆放物品：之后放置的才用新数据，价格变动可在「历史」中对照。</p>
      <label className="inv-bar">
        <Search size={14} />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索名称、品类或 SKU" aria-label="搜索商品" />
      </label>
      <div className="inv-kinds">
        <button type="button" className={`inv-chip${kind === 'all' ? ' on' : ''}`} onClick={() => setKind('all')}>全部 {items.length}</button>
        {kinds.map(k => <button key={k} type="button" className={`inv-chip${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>{k}</button>)}
      </div>
      <div className="ed-pair inv-io">
        <button type="button" className="ed-border" onClick={doExport}><Download size={13} /> 导出 JSON</button>
        <button type="button" className="ed-border" onClick={() => file.current?.click()}><Upload size={13} /> 导入 JSON</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void doImport(f); }} />
      </div>
      {list.length === 0 && <p className="inv-empty">{items.length === 0 ? '还没有自有商品，可先导入 JSON。' : '没有符合条件的商品。'}</p>}
      {list.map(p => {
        const alt = alts[p.sku];
        const on = edit === p.sku;
        return (
          <div className="inv-card" key={p.sku}>
            <div className="inv-head">
              <span className="inv-dot" style={{ background: COLOR.test(p.color) ? p.color : '#94a3b8' }} />
              <span className="inv-name" title={p.name}>{p.name}</span>
              <button type="button" className="inv-ico" title={p.favorite ? '取消收藏' : '收藏'} aria-pressed={!!p.favorite} onClick={() => patch(p.sku, x => ({ ...x, favorite: !x.favorite }))}>
                <Star size={14} fill={p.favorite ? 'currentColor' : 'none'} />
              </button>
            </div>
            <div className="inv-meta">{p.kind} · {dim(p.w)}×{dim(p.d)}×{dim(p.h)} m · {p.sku}</div>
            <div className="inv-price">{p.price === null ? '未定价' : money(p.price)}</div>
            {alt && <div className="inv-alt">平替参考：{alt.name}（{dim(alt.w)}×{dim(alt.d)} m）{money(alt.price as number)}，省 {money((p.price as number) - (alt.price as number))}</div>}
            {on ? (
              <div className="inv-edit">
                <input value={draft.name} maxLength={60} placeholder="名称" onChange={e => setDraft({ ...draft, name: e.target.value })} />
                <input value={draft.kind} maxLength={24} placeholder="品类" onChange={e => setDraft({ ...draft, kind: e.target.value })} />
                <input value={draft.price} inputMode="decimal" placeholder="价格（留空为未定价）" onChange={e => setDraft({ ...draft, price: e.target.value })} />
                <div className="inv-acts">
                  <button type="button" className="ed-primary" onClick={() => commit(p)}>保存</button>
                  <button type="button" className="txt" onClick={() => setEdit(null)}>取消</button>
                </div>
              </div>
            ) : del === p.sku ? (
              <div className="inv-acts">
                <span className="inv-err">确认删除「{p.name}」？</span>
                <button type="button" className="ed-primary" onClick={() => { save(items.filter(x => x.sku !== p.sku)); setDel(null); setMsg('已从商品库删除，已摆放的物品不受影响'); }}>确认删除</button>
                <button type="button" className="txt" onClick={() => setDel(null)}>取消</button>
              </div>
            ) : (
              <div className="inv-acts">
                <button type="button" className="ed-primary" onClick={() => { place(p); setMsg(`已放置「${p.name}」，之后改库不会回写到它`); }}><Plus size={13} /> 放置</button>
                <button type="button" className="txt" onClick={() => startEdit(p)}><Pencil size={12} /> 编辑</button>
                <button type="button" className="txt" onClick={() => setOpen(open === p.sku ? null : p.sku)}><History size={12} /> 历史</button>
                <button type="button" className="txt inv-del" onClick={() => { setDel(p.sku); setEdit(null); setOpen(null); }}><Trash2 size={12} /> 删除</button>
              </div>
            )}
            {open === p.sku && !on && (
              <div className="inv-hist">
                <div className="inv-row"><span>当前</span><span>{p.price === null ? '未定价' : money(p.price)}</span></div>
                {(p.history ?? []).length === 0 ? <div>暂无历史价格</div> : [...(p.history ?? [])].reverse().map((h, i) => (
                  <div className="inv-row" key={`${h.date}-${i}`}><span>{h.date}</span><span>{money(h.price)}</span></div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {msg && <div className="inv-msg" role="status">{msg}</div>}
    </div>
  );
}
