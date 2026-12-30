import { useMemo, useState } from 'react';
import type { Design, Piece, Product } from './design';
import { estimate, money, extent } from './design';
import { billable } from './geometry';
import { AlertTriangle, Info, Download, DoorOpen, ScanSearch } from 'lucide-react';

type Rect = { x: number; z: number; w: number; d: number };
type Opening = { room: string; x: number; z: number; axis: 'x' | 'z'; kind: 'door' | 'window'; w: number };
type Finding = { room: string; title: string; detail: string; index?: number; level: 'warn' | 'note' };

const GRID = 0.25, SIDE = 0.45, FRONT = 0.5, TV_NEAR = 1.2, TV_FAR = 4.5;

function foot(it: Piece): [number, number, number, number] {
  const [w, d] = extent(it);
  return [it.x - w / 2, it.z - d / 2, it.x + w / 2, it.z + d / 2];
}
const overlap = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const kindOf = (it: Product) => (it.kind || '').toLowerCase();
const nameOf = (it: Product) => (it.name || '').toLowerCase();
const isBed = (it: Product) => kindOf(it).includes('bed') || (nameOf(it).includes('床') && !nameOf(it).includes('柜') && !nameOf(it).includes('桌'));
const isSofa = (it: Product) => kindOf(it).includes('sofa') || nameOf(it).includes('沙发');
const isTv = (it: Product) => kindOf(it).includes('tv') || kindOf(it).includes('television') || kindOf(it).includes('screen') || (nameOf(it).includes('电视') && !nameOf(it).includes('柜'));
const isCab = (it: Product) => ['cabinet', 'wardrobe', 'closet', 'dresser', 'sideboard', 'storage'].some(k => kindOf(it).includes(k)) || ['柜', '橱', '储物', '衣柜', '斗柜'].some(k => nameOf(it).includes(k));

function minGap(f: number[], r: Rect, others: number[][], dir: 'L' | 'R' | 'U' | 'D'): number {
  let gap = dir === 'L' ? f[0] - r.x : dir === 'R' ? r.x + r.w - f[2] : dir === 'U' ? f[1] - r.z : r.z + r.d - f[3];
  for (const o of others) {
    if (dir === 'L' && o[2] <= f[0] + 1e-6 && o[3] > f[1] && o[1] < f[3]) gap = Math.min(gap, f[0] - o[2]);
    else if (dir === 'R' && o[0] >= f[2] - 1e-6 && o[3] > f[1] && o[1] < f[3]) gap = Math.min(gap, o[0] - f[2]);
    else if (dir === 'U' && o[3] <= f[1] + 1e-6 && o[2] > f[0] && o[0] < f[2]) gap = Math.min(gap, f[1] - o[3]);
    else if (dir === 'D' && o[1] >= f[3] - 1e-6 && o[2] > f[0] && o[0] < f[2]) gap = Math.min(gap, o[1] - f[3]);
  }
  return Math.max(0, gap);
}

function doorsPassable(room: Rect, doors: Opening[], items: Piece[]): boolean {
  const G = GRID;
  const nx = Math.max(1, Math.ceil(room.w / G));
  const nz = Math.max(1, Math.ceil(room.d / G));
  if (nx * nz > 40000) return true;
  const blocked = new Uint8Array(nx * nz);
  for (const it of items) {
    const [x0, z0, x1, z1] = foot(it);
    const c0 = Math.max(0, Math.floor((x0 - room.x) / G)), c1 = Math.min(nx - 1, Math.floor((x1 - room.x - 1e-9) / G));
    const r0 = Math.max(0, Math.floor((z0 - room.z) / G)), r1 = Math.min(nz - 1, Math.floor((z1 - room.z - 1e-9) / G));
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) blocked[r * nx + c] = 1;
  }
  const cell = (x: number, z: number) => {
    const c = Math.min(nx - 1, Math.max(0, Math.floor((x - room.x) / G)));
    const r = Math.min(nz - 1, Math.max(0, Math.floor((z - room.z) / G)));
    return r * nx + c;
  };
  const doorCells = doors.map(d => {
    let x = d.x, z = d.z;
    if (d.axis === 'x') z = Math.abs(d.z - room.z) < 0.1 ? room.z + G / 2 : room.z + room.d - G / 2;
    else x = Math.abs(d.x - room.x) < 0.1 ? room.x + G / 2 : room.x + room.w - G / 2;
    return cell(x, z);
  });
  const start = doorCells[0];
  if (blocked[start]) return false;
  const targets = new Set(doorCells.slice(1));
  const seen = new Uint8Array(nx * nz);
  seen[start] = 1;
  const q = [start];
  let h = 0;
  while (h < q.length) {
    const cur = q[h++], c = cur % nx, r = (cur / nx) | 0;
    const ns = [c + 1 < nx ? cur + 1 : -1, c - 1 >= 0 ? cur - 1 : -1, r + 1 < nz ? cur + nx : -1, r - 1 >= 0 ? cur - nx : -1];
    for (const n of ns) if (n >= 0 && !seen[n] && !blocked[n]) { seen[n] = 1; q.push(n); }
  }
  for (const t of targets) if (!seen[t]) return false;
  return true;
}

export function review(p: Design): Finding[] {
  const out: Finding[] = [];
  const rooms = p.rooms;
  const rectOf = (name: string): Rect => rooms.find(r => r.name === name) ?? { x: 0, z: 0, w: p.width, d: p.depth };
  const feet = p.items.map(it => ({ it, f: foot(it), room: rectOf(it.room) }));
  const othersOf = (idx: number, name: string) => feet.filter((_, j) => j !== idx && feet[j].it.room === name).map(g => g.f);

  // 家具越界
  p.items.forEach((it, i) => {
    const r = rectOf(it.room), f = foot(it), T = 0.02;
    if (f[0] < r.x - T || f[1] < r.z - T || f[2] > r.x + r.w + T || f[3] > r.z + r.d + T)
      out.push({ room: it.room, level: 'warn', title: `${it.name} 超出房间边界`, detail: `把 ${it.name} 移回「${it.room}」范围内。`, index: i });
  });

  // 家具重叠（网格分桶，避免 n²）
  const CELL = 1, grid = new Map<string, number[]>();
  feet.forEach((g, i) => {
    const [x0, z0, x1, z1] = g.f;
    for (let cx = Math.floor(x0 / CELL); cx * CELL < x1; cx++)
      for (let cz = Math.floor(z0 / CELL); cz * CELL < z1; cz++) {
        const k = `${cx}:${cz}`, a = grid.get(k);
        if (a) a.push(i); else grid.set(k, [i]);
      }
  });
  const seen = new Set<string>();
  for (const list of grid.values())
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const i = Math.min(list[a], list[b]), j = Math.max(list[a], list[b]), key = `${i}:${j}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (overlap(feet[i].f, feet[j].f))
        out.push({ room: feet[i].it.room, level: 'warn', title: `${feet[i].it.name} 与 ${feet[j].it.name} 重叠`, detail: '建议错开摆放、调整尺寸或更换位置。', index: i });
    }

  // 床边 / 柜前净距
  p.items.forEach((it, i) => {
    const r = rectOf(it.room), f = foot(it), others = othersOf(i, it.room);
    if (isBed(it)) {
      const [w, d] = extent(it), horiz = w >= d;
      const g1 = minGap(f, r, others, horiz ? 'U' : 'L'), g2 = minGap(f, r, others, horiz ? 'D' : 'R');
      if (g1 < SIDE && g2 < SIDE)
        out.push({ room: it.room, level: 'note', title: `${it.name} 两侧上下床净距不足`, detail: `两侧通行约 ${g1.toFixed(2)}m / ${g2.toFixed(2)}m，建议至少一侧 ≥0.45m（体验假设）。`, index: i });
    }
    if (isCab(it)) {
      const gaps = [minGap(f, r, others, 'L'), minGap(f, r, others, 'R'), minGap(f, r, others, 'U'), minGap(f, r, others, 'D')];
      if (gaps.every(g => g < FRONT))
        out.push({ room: it.room, level: 'note', title: `${it.name} 柜前操作净距不足`, detail: '四周通行空间均 <0.5m，建议至少一侧 ≥0.5m 便于开门取物（体验假设）。', index: i });
    }
  });

  // 沙发—电视距离
  for (const room of rooms) {
    const its = p.items.filter(x => x.room === room.name);
    const sofas = its.filter(isSofa), tvs = its.filter(isTv);
    if (!sofas.length || !tvs.length) continue;
    for (const s of sofas) {
      let bd = Infinity, tv = tvs[0];
      for (const t of tvs) { const d = Math.hypot(s.x - t.x, s.z - t.z); if (d < bd) { bd = d; tv = t; } }
      if (bd < TV_NEAR) out.push({ room: room.name, level: 'note', title: '沙发距电视过近', detail: `${s.name} 距 ${tv.name} 约 ${bd.toFixed(1)}m，建议 1.5–4m。`, index: p.items.indexOf(s) });
      else if (bd > TV_FAR) out.push({ room: room.name, level: 'note', title: '沙发距电视过远', detail: `${s.name} 距 ${tv.name} 约 ${bd.toFixed(1)}m，建议 1.5–4m。`, index: p.items.indexOf(s) });
    }
  }

  // 门扇开合与家具冲突
  for (const op of p.openings ?? []) {
    if (op.kind !== 'door') continue;
    const r = rectOf(op.room), tol = 0.1;
    let x0 = 0, x1 = 0, z0 = 0, z1 = 0;
    if (op.axis === 'x') {
      const onTop = Math.abs(op.z - r.z) < tol, onBottom = Math.abs(op.z - (r.z + r.d)) < tol;
      if (!onTop && !onBottom) continue;
      x0 = op.x - op.w / 2; x1 = op.x + op.w / 2;
      if (onTop) { z0 = op.z; z1 = op.z + op.w; } else { z0 = op.z - op.w; z1 = op.z; }
    } else {
      const onLeft = Math.abs(op.x - r.x) < tol, onRight = Math.abs(op.x - (r.x + r.w)) < tol;
      if (!onLeft && !onRight) continue;
      z0 = op.z - op.w / 2; z1 = op.z + op.w / 2;
      if (onLeft) { x0 = op.x; x1 = op.x + op.w; } else { x0 = op.x - op.w; x1 = op.x; }
    }
    for (let i = 0; i < p.items.length; i++) {
      if (p.items[i].room !== op.room) continue;
      const f = foot(p.items[i]);
      if (f[0] < x1 && x0 < f[2] && f[1] < z1 && z0 < f[3]) {
        out.push({ room: op.room, level: 'warn', title: '门扇开合被家具阻挡', detail: `「${op.room}」的门活动范围与 ${p.items[i].name} 冲突，建议挪开或调整门开向。`, index: i });
        break;
      }
    }
  }

  // 门与门之间通行（占用网格 + BFS）
  for (const room of rooms) {
    const doors = (p.openings ?? []).filter(op => op.kind === 'door' && op.room === room.name);
    if (doors.length < 2) continue;
    const its = p.items.filter(x => x.room === room.name);
    if (!its.length) continue;
    if (!doorsPassable(room, doors, its))
      out.push({ room: room.name, level: 'warn', title: '门与门之间通行受阻', detail: `「${room.name}」的 ${doors.length} 扇门之间被家具阻断（按 ${GRID}m 网格连通判断，体验假设，非安全结论）。` });
  }

  return out;
}

function buildTxt(p: Design, findings: Finding[], est: ReturnType<typeof estimate>): string {
  const L: string[] = [];
  L.push('栖境 · 全屋模拟入住巡检报告');
  L.push(`设计：${p.name}｜全屋 ${p.width}m × ${p.depth}m｜预算 ${money(p.budget)}`);
  L.push(`估价：${money(est.total)}（硬装 ${money(est.hard)}｜软装 ${money(est.soft)}${est.unpriced ? `｜未定价 ${est.unpriced} 件` : ''}）`);
  L.push(`计价房间：${p.rooms.filter(r => billable(p, r.name)).map(r => r.name).join('、') || '未设置'}`);
  L.push('');
  if (!findings.length) L.push('巡检结论：未发现需要调整的问题，模拟入住体验良好。');
  else {
    const w = findings.filter(f => f.level === 'warn').length;
    L.push(`巡检结论：共 ${findings.length} 项（需调整 ${w}，提示 ${findings.length - w}）。`);
    L.push('');
    for (const room of Array.from(new Set(findings.map(f => f.room)))) {
      L.push(`【${room}】`);
      for (const f of findings.filter(x => x.room === room)) {
        L.push(`  ${f.level === 'warn' ? '[需调整]' : '[提示]'} ${f.title}`);
        L.push(`    ${f.detail}`);
      }
      L.push('');
    }
  }
  L.push('说明：净距与通行宽度均为模拟入住体验假设，不构成安全、消防或无障碍合规结论。');
  return L.join('\n');
}

function download(name: string, text: string) {
  const blob = new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const CSS = `
.rr-root{width:360px;max-width:100%;box-sizing:border-box;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:14px;padding:14px;font-size:13px;line-height:1.5;display:flex;flex-direction:column;gap:10px;font-family:system-ui,-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;}
.rr-head{display:flex;align-items:flex-start;gap:8px;} .rr-ico{color:var(--sub);margin-top:2px;flex:none;} .rr-title{font-size:15px;font-weight:600;} .rr-sub{color:var(--sub);font-size:12px;}
.rr-est{display:flex;flex-direction:column;gap:2px;background:var(--tint);border-radius:10px;padding:8px 10px;} .rr-est b{font-size:15px;}
.rr-tags{display:flex;gap:8px;flex-wrap:wrap;}
.rr-badge{display:inline-flex;align-items:center;gap:4px;font-size:12px;padding:3px 8px;border-radius:999px;border:1px solid var(--line);}
.rr-badge.warn{color:#c0392b;background:#fdf1ef;border-color:#f3d5d1;} .rr-badge.note{color:#b7791f;background:#fdf6e3;border-color:#f3e2b3;} .rr-badge.ok{color:#2e7d32;background:#eef7ef;border-color:#cfe5d1;}
.rr-filters{display:flex;gap:6px;flex-wrap:wrap;}
.rr-chip{border:1px solid var(--line);background:var(--panel);color:var(--sub);border-radius:999px;padding:3px 10px;font-size:12px;cursor:pointer;}
.rr-chip.on{background:var(--tint);color:var(--ink);border-color:var(--pale);font-weight:500;}
.rr-list{display:flex;flex-direction:column;gap:8px;max-height:260px;overflow:auto;}
.rr-item{display:flex;gap:8px;align-items:flex-start;text-align:left;border:1px solid var(--line);border-radius:10px;padding:8px 9px;background:var(--panel);cursor:pointer;}
.rr-item:hover{border-color:var(--pale);} .rr-item.warn{border-left:3px solid #e6483d;} .rr-item.note{border-left:3px solid #f0b429;}
.rr-item-ico{color:var(--sub);flex:none;margin-top:1px;} .rr-item.warn .rr-item-ico{color:#c0392b;} .rr-item.note .rr-item-ico{color:#b7791f;}
.rr-item-body{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0;}
.rr-item-title{font-weight:500;font-size:12.5px;} .rr-item-detail{color:var(--sub);font-size:12px;} .rr-item-go{color:var(--sub);font-size:12px;flex:none;align-self:center;}
.rr-empty{display:flex;flex-direction:column;align-items:center;gap:6px;color:var(--sub);padding:18px 8px;text-align:center;}
.rr-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}
.rr-export{display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:5px 10px;}
.rr-note{color:var(--sub);font-size:11px;border-top:1px dashed var(--line);padding-top:8px;}
`;

export default function RoomReview({ p, choose, pick }: { p: Design; choose: (n: string) => void; pick: (i: number) => void }) {
  const findings = useMemo(() => review(p), [p]);
  const est = useMemo(() => estimate(p), [p]);
  const [filter, setFilter] = useState('');
  const filtered = filter ? findings.filter(f => f.room === filter) : findings;
  const sorted = [...filtered].sort((a, b) => (a.level === 'warn' ? 0 : 1) - (b.level === 'warn' ? 0 : 1));
  const warns = findings.filter(f => f.level === 'warn').length;
  const notes = findings.length - warns;
  const billableRooms = p.rooms.filter(r => billable(p, r.name)).map(r => r.name);
  const exportTxt = () => download(`${p.name || '全屋'}-入住巡检.txt`, buildTxt(p, findings, est));

  return (
    <div className="rr-root">
      <style>{CSS}</style>
      <div className="rr-head">
        <ScanSearch size={16} className="rr-ico" />
        <div>
          <div className="rr-title">模拟入住巡检</div>
          <div className="rr-sub">{p.name} · 全屋 {p.width}×{p.depth}m · {p.rooms.length} 个房间</div>
        </div>
      </div>

      <div className="rr-est">
        <span>估价 <b>{money(est.total)}</b> · 硬装 {money(est.hard)} · 软装 {money(est.soft)}</span>
        {est.unpriced > 0 && <span className="rr-sub">{est.unpriced} 件商品未定价</span>}
      </div>

      <div className="rr-tags">
        <span className={`rr-badge ${warns ? 'warn' : 'ok'}`}><AlertTriangle size={12} /> 需调整 {warns}</span>
        <span className="rr-badge note"><Info size={12} /> 提示 {notes}</span>
      </div>

      <div className="rr-filters">
        <button className={`rr-chip txt ${!filter ? 'on' : ''}`} onClick={() => setFilter('')}>全部</button>
        {p.rooms.map(r => (
          <button key={r.name} className={`rr-chip txt ${filter === r.name ? 'on' : ''}`}
            onClick={() => { setFilter(r.name); choose(r.name); }}>{r.name}</button>
        ))}
      </div>

      <div className="rr-list">
        {sorted.length === 0 ? (
          <div className="rr-empty">
            <DoorOpen size={18} />
            <div>{filter ? `「${filter}」没有需要调整的地方` : '全屋暂未发现需要调整的地方'}</div>
            <div className="rr-sub">模拟入住体验良好</div>
          </div>
        ) : sorted.map((f, i) => (
          <button key={i} className={`rr-item ${f.level}`}
            onClick={() => (f.index !== undefined ? pick(f.index) : choose(f.room))}>
            <span className="rr-item-ico">{f.level === 'warn' ? <AlertTriangle size={13} /> : <Info size={13} />}</span>
            <span className="rr-item-body">
              <span className="rr-item-title">{f.room} · {f.title}</span>
              <span className="rr-item-detail">{f.detail}</span>
            </span>
            <span className="rr-item-go">定位 ›</span>
          </button>
        ))}
      </div>

      <div className="rr-foot">
        <button className="ed-primary rr-export" onClick={exportTxt}><Download size={14} /> 导出报告</button>
        <span className="rr-sub">{billableRooms.length ? `计价房间：${billableRooms.join('、')}` : '未设置计价房间'}</span>
      </div>
      <div className="rr-note">* 净距与通行宽度为模拟入住体验假设，不构成安全、消防或无障碍合规结论。</div>
    </div>
  );
}
