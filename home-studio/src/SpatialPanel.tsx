import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Archive, Bed, Sofa, Table, Armchair, Leaf,
  Lightbulb, AirVent, Fan, Cctv, Radar, Package,
} from 'lucide-react';
import type { Design, Piece } from './design';
import { estimate, money, extent } from './design';
import { billable } from './geometry';

type Sp = { yaw: number; range: number; fov: number };
type Mode = 'cov' | 'light' | 'ac';
type Pt = [number, number];

const KIND_ICON: Record<string, LucideIcon> = { cabinet: Archive, sofa: Sofa, bed: Bed, table: Table, chair: Armchair, plant: Leaf, light: Lightbulb, ac: AirVent, fan: Fan, camera: Cctv, sensor: Radar, other: Package };
const KIND_LABEL: Record<string, string> = { cabinet: '高柜', sofa: '沙发', bed: '床', table: '桌', chair: '椅', plant: '绿植', light: '灯', ac: '空调', fan: '风扇', camera: '摄像头', sensor: '传感器', other: '其他' };
const KIND_COLOR: Record<string, string> = { cabinet: '#b0835c', sofa: '#8d6e63', bed: '#7e57c2', table: '#a1887f', chair: '#90a4ae', plant: '#66bb6a', light: '#f4b400', ac: '#29b6f6', fan: '#00acc1', camera: '#3b82f6', sensor: '#8b5cf6', other: '#78909c' };

function defSp(it: Piece): Sp {
  return it.spatial ?? (it.kind === 'camera' ? { yaw: 0, range: 3.5, fov: 90 } : { yaw: 0, range: 3, fov: 360 });
}
function corners(it: Piece): Pt[] {
  const [w, d] = extent(it);
  const a = (it.angle ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const out: Pt[] = [];
  for (const [hx, hz] of [[w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2], [w / 2, -d / 2]]) {
    out.push([it.x + c * hx - s * hz, it.z + s * hx + c * hz]);
  }
  return out;
}
function raySeg(px: number, pz: number, dx: number, dz: number, ax: number, az: number, bx: number, bz: number) {
  const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-12) return Infinity;
  const t = ((ax - px) * ez - (az - pz) * ex) / den;
  const u = ((ax - px) * dz - (az - pz) * dx) / den;
  return t > 1e-9 && u >= 0 && u <= 1 ? t : Infinity;
}
function rayRect(px: number, pz: number, dx: number, dz: number, rx: number, rz: number, rw: number, rd: number) {
  let t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (rx + rw - px) / dx); else if (dx < -1e-9) t = Math.min(t, (rx - px) / dx);
  if (dz > 1e-9) t = Math.min(t, (rz + rd - pz) / dz); else if (dz < -1e-9) t = Math.min(t, (rz - pz) / dz);
  return t;
}
function rayPoly(px: number, pz: number, dx: number, dz: number, cs: Pt[]) {
  let m = Infinity;
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i], b = cs[(i + 1) % cs.length];
    const t = raySeg(px, pz, dx, dz, a[0], a[1], b[0], b[1]);
    if (t < m) m = t;
  }
  return m;
}
function sector(cx: number, cz: number, sp: Sp, room: Design['rooms'][number], blockers: Piece[], occlude: boolean): Pt[] {
  const steps = sp.fov >= 360 ? 72 : 48;
  const out: Pt[] = [];
  for (let k = 0; k <= steps; k++) {
    const ang = (sp.fov >= 360 ? k / steps * 360 : sp.yaw - sp.fov / 2 + sp.fov * k / steps) * Math.PI / 180;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    let d = rayRect(cx, cz, dx, dz, room.x, room.z, room.w, room.d);
    if (occlude) for (const b of blockers) { const t = rayPoly(cx, cz, dx, dz, corners(b)); if (t < d) d = t; }
    d = Math.min(d, sp.range);
    out.push([cx + dx * d, cz + dz * d]);
  }
  return out;
}
function polyArea(pts: Pt[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}
function pointIn(px: number, pz: number, pts: Pt[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
    if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export default function SpatialPanel({ p, room, change, pick }: { p: Design; room: string; change: (p: Design) => void; pick: (index: number) => void }) {
  const [mode, setMode] = useState<Mode>('cov');
  const [drag, setDrag] = useState<{ i: number; kind: 'yaw' | 'range' } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pRef = useRef(p); pRef.current = p;

  const rooms = [p.rooms.find(r=>r.name===room)??p.rooms[0]];
  const cur = rooms.find(r => r.name === room) ?? rooms[0];
  if (!cur) return <div className="sp-panel">没有房间数据</div>;

  const items = p.items;
  const devices = items.map((it, i) => ({ it, i })).filter(x => x.it.room === cur.name && (x.it.kind === 'camera' || x.it.kind === 'sensor'));
  const blockers = items.filter(it => it.room === cur.name && ['cabinet','wardrobe','other','fridge'].includes(it.kind)&&it.h>1.35);

  const pad = 0.6;
  const minX = Math.min(...rooms.map(r => r.x)) - pad, minZ = Math.min(...rooms.map(r => r.z)) - pad;
  const maxX = Math.max(...rooms.map(r => r.x + r.w)) + pad, maxZ = Math.max(...rooms.map(r => r.z + r.d)) + pad;
  const W = maxX - minX, H = maxZ - minZ;
  const svgW = 360, svgH = 280;
  const scale = Math.min(svgW / W, svgH / H);
  const S = (x: number) => (x - minX) * scale, T = (z: number) => (z - minZ) * scale;

  const devData = devices.map(d => {
    const sp = defSp(d.it);
    const act = sector(d.it.x, d.it.z, sp, cur, blockers, true);
    const ideal = sector(d.it.x, d.it.z, sp, cur, blockers, false);
    const idealArea = Math.PI * sp.range * sp.range * Math.min(sp.fov, 360) / 360;
    const actArea = polyArea([[d.it.x, d.it.z], ...act]);
    return { d, sp, act, ideal, idealArea, actArea };
  });

  let covered = 0, total = 0;
  for (let gx = cur.x + 0.15; gx < cur.x + cur.w; gx += 0.3)
    for (let gz = cur.z + 0.15; gz < cur.z + cur.d; gz += 0.3) {
      total++;
      if (devData.some(dd => pointIn(gx, gz, [[dd.d.it.x,dd.d.it.z],...dd.act]))) covered++;
    }
  const covPct = total ? Math.round(covered / total * 100) : 0;
  const blind=cur.w*cur.d*(1-covPct/100);

  const est = estimate(p);
  const isBillable = billable(p, cur.name);

  function patch(i: number, part: Partial<Sp>) {
    const base = pRef.current;
    change({ ...base, items: base.items.map((x, k) => k === i ? { ...x, spatial: { ...defSp(x), ...part } } : x) });
  }
  function addDevice(kind: 'camera' | 'sensor') {
    const it: Piece = {
      sku: `virt-${kind}-${Date.now()}`, name: kind === 'camera' ? '虚拟摄像头' : '虚拟传感器', kind,
      w: 0.3, d: 0.3, h: 0.6, color: kind === 'camera' ? '#3b82f6' : '#8b5cf6', price: null,
      x: cur.x + cur.w / 2, z: cur.z + cur.d / 2, room: cur.name, angle: 0,
      spatial: kind === 'camera' ? { yaw: -90, range: 3.5, fov: 90 } : { yaw: 0, range: 3, fov: 360 },
    };
    change({ ...p, items: [...p.items, it] });
  }

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const r = svgRef.current?.getBoundingClientRect(); if (!r) return;
      const mx = (e.clientX - r.left) / scale + minX, mz = (e.clientY - r.top) / scale + minZ;
      const it = pRef.current.items[drag.i]; if (!it) return;
      if (drag.kind === 'yaw') patch(drag.i, { yaw: Math.round(Math.atan2(mz - it.z, mx - it.x) * 180 / Math.PI) });
      else patch(drag.i, { range: Math.max(0.5, Math.min(14, Math.hypot(mx - it.x, mz - it.z))) });
    };
    const up = () => setDrag(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [drag]);

  const zonePath = (cx: number, cz: number, pts: Pt[]) => `M ${cx} ${cz} ` + pts.map(pt => `L ${pt[0]} ${pt[1]}`).join(' ') + ' Z';

  return (
    <div className="sp-panel">
      <style>{`
        .sp-panel{width:100%;max-width:100%;display:flex;flex-direction:column;gap:10px;color:var(--ink);font-size:13px;}
        .sp-svg{width:100%;height:280px;background:var(--pale);border:1px solid var(--line);border-radius:12px;touch-action:none;display:block;}
        .sp-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
        .sp-on{background:var(--tint);color:var(--ink);font-weight:600;}
        .sp-hint{font-size:11px;color:var(--sub);}
        .sp-stat{display:flex;gap:8px;}
        .sp-stat>div{flex:1;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:6px 8px;}
        .sp-stat b{display:block;font-size:15px;margin-top:2px;}
        .sp-stat span{font-size:11px;color:var(--sub);}
        .sp-list{display:flex;flex-direction:column;gap:4px;max-height:120px;overflow:auto;}
        .sp-dev{display:flex;align-items:center;gap:6px;padding:5px 8px;border:1px solid var(--line);border-radius:8px;cursor:pointer;background:var(--panel);}
        .sp-dev:hover{background:var(--soft);}
        .sp-sub{font-size:11px;color:var(--sub);}
        .sp-dev .sp-sub{margin-left:auto;}
        .sp-foot{background:var(--soft);border:1px dashed var(--line);border-radius:8px;padding:8px;}
        .sp-est{font-weight:600;margin:2px 0;}
      `}</style>

      <div className="sp-row">
        {(['cov', 'light', 'ac'] as Mode[]).map(m => (
          <button key={m} className={`txt ${mode === m ? 'sp-on' : ''}`} onClick={() => setMode(m)}>
            {m === 'cov' ? '覆盖' : m === 'light' ? '灯光' : '空调'}
          </button>
        ))}
        <span className="sp-hint">{mode === 'cov' ? '拖拽圆点调方向、方点调范围' : '作用范围示意'}</span>
      </div>

      <svg ref={svgRef} className="sp-svg" viewBox={`0 0 ${svgW} ${svgH}`} onPointerDown={() => setDrag(null)}>
        <g transform={`translate(${-minX * scale},${-minZ * scale}) scale(${scale})`}>
          {rooms.map(r => (
            <rect key={r.name} x={r.x} y={r.z} width={r.w} height={r.d}
              fill={r.name === cur.name ? '#eef2ff' : '#f7f8fa'} stroke={r.name === cur.name ? '#8ea2d6' : '#ccd2dc'}
              strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          ))}
          {p.openings?.filter(o => o.room === cur.name).map((o, i) => (
            <line key={i} x1={o.x} y1={o.z} x2={o.axis === 'x' ? o.x + o.w : o.x} y2={o.axis === 'x' ? o.z : o.z + o.w}
              stroke="#f59e0b" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
          ))}

          {mode === 'cov' && devData.map(dd => {
            const col = dd.d.it.kind === 'camera' ? '#3b82f6' : '#8b5cf6';
            return (
              <g key={dd.d.i}>
                <path d={zonePath(dd.d.it.x, dd.d.it.z, dd.ideal)} fill={col} fillOpacity={0.12} stroke="none" />
                <path d={zonePath(dd.d.it.x, dd.d.it.z, dd.act)} fill={col} fillOpacity={0.28} stroke={col} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
          {mode === 'light' && items.filter(it => it.room === cur.name && it.kind === 'light').map(it => (
            <circle key={it.entityId ?? (it.sku+items.indexOf(it))} cx={it.x} cy={it.z} r={it.spatial?.range ?? 2.5} fill="#f4b400" fillOpacity={0.18} stroke="#eab308" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {mode === 'ac' && items.filter(it => it.room === cur.name && (it.kind === 'ac' || it.kind === 'fan')).map(it => {
            const sp: Sp = it.spatial ?? { yaw: -90, range: 3, fov: 70 };
            return <path key={it.entityId ?? (it.sku+items.indexOf(it))} d={zonePath(it.x, it.z, sector(it.x, it.z, sp, cur, blockers, false))} fill="#29b6f6" fillOpacity={0.18} stroke="#0ea5e9" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
          })}

          {items.map((it, i) => {
            const cs = corners(it);
            const inRoom = it.room === cur.name;
            return (
              <polygon key={i} points={cs.map(c => `${c[0]},${c[1]}`).join(' ')}
                fill={KIND_COLOR[it.kind] ?? '#78909c'} fillOpacity={inRoom ? 0.75 : 0.2}
                stroke="#334155" strokeOpacity={inRoom ? 0.6 : 0.15} strokeWidth={1} vectorEffect="non-scaling-stroke"
                style={{ cursor: 'pointer' }} onPointerDown={e => { e.stopPropagation(); pick(i); }} />
            );
          })}
        </g>

        {rooms.map(r => (
          <text key={r.name} x={S(r.x + 0.15)} y={T(r.z + 0.18)} fontSize={11} fill={r.name === cur.name ? '#3b5aa7' : '#98a1ad'}>{r.name}</text>
        ))}
        {mode === 'cov' && devData.map(dd => {
          const it = dd.d.it, col = it.kind === 'camera' ? '#3b82f6' : '#8b5cf6';
          const a = dd.sp.yaw * Math.PI / 180;
          const hx = S(it.x + Math.cos(a) * 0.9), hz = T(it.z + Math.sin(a) * 0.9);
          const rx = S(it.x + Math.cos(a) * dd.sp.range), rz = T(it.z + Math.sin(a) * dd.sp.range);
          return (
            <g key={`h${dd.d.i}`}>
              <line x1={S(it.x)} y1={T(it.z)} x2={rx} y2={rz} stroke={col} strokeWidth={1} strokeDasharray="3 2" />
              <circle cx={S(it.x)} cy={T(it.z)} r={3.5} fill={col} />
              <circle cx={hx} cy={hz} r={6} fill="#fff" stroke={col} strokeWidth={2} style={{ cursor: 'grab' }}
                onPointerDown={e => { e.stopPropagation(); e.preventDefault(); pick(dd.d.i); setDrag({ i: dd.d.i, kind: 'yaw' }); }} />
              <circle cx={rx} cy={rz} r={7} fill={col} stroke="#fff" strokeWidth={2} style={{ cursor: 'ns-resize' }}
                onPointerDown={e => { e.stopPropagation(); e.preventDefault(); pick(dd.d.i); setDrag({ i: dd.d.i, kind: 'range' }); }} />
            </g>
          );
        })}
      </svg>

      <div className="sp-row sp-legend">
        {Object.keys(KIND_COLOR).filter(k => items.some(it => it.room === cur.name && it.kind === k)).map(k => (
          <span key={k} className="sp-sub" style={{ color: KIND_COLOR[k] }}>●{KIND_LABEL[k] ?? k}</span>
        ))}
      </div>

      <div className="sp-stat">
        <div><span>感知覆盖</span><b>{covPct}%</b></div>
        <div><span>未覆盖面积</span><b>{blind.toFixed(2)}m²</b></div>
        <div><span>设备数</span><b>{devData.length}</b></div>
      </div>

      {devData.length > 0 && (
        <div className="sp-list">
          {devData.map(dd => {
            const Icon = KIND_ICON[dd.d.it.kind] ?? Package;
            return (
              <div key={dd.d.i} className="sp-dev" onClick={() => pick(dd.d.i)}>
                <Icon size={14} />
                <span>{dd.d.it.name}</span>
                <span className="sp-sub">朝向{dd.sp.yaw}° · {dd.sp.range.toFixed(1)}m · {dd.sp.fov}°</span>
              </div>
            );
          })}
        </div>
      )}

      <div className="ed-pair">
        <button className="ed-primary ed-border" onClick={() => addDevice('camera')}><Cctv size={14} /> 加摄像头</button>
        <button className="ed-primary ed-border" onClick={() => addDevice('sensor')}><Radar size={14} /> 加传感器</button>
      </div>

      <div className="sp-foot">
        <div className="sp-sub">费用预估（软装 / 硬装 / 合计）{isBillable ? '· 本房间计价' : '· 本房间不计价'}</div>
        <div className="sp-est">{money(est.soft)} / {money(est.hard)} / {money(est.total)}{est.unpriced > 0 ? <span className="sp-sub"> · {est.unpriced} 项未定价</span> : null}</div>
        <div className="sp-sub">上方覆盖/盲区为射线物理模型，独立于费用预估</div>
      </div>
    </div>
  );
}
