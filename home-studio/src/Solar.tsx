import { useMemo } from 'react';
import { Sun, Sunrise, Sunset, Building2, MapPin } from 'lucide-react';




export type SunPlan = { lat: number; lon: number; north: number; date: string; hour: number; floor: number; obstacle: number; distance: number };

const RAD = Math.PI / 180, DEG = 180 / Math.PI, FL = 2.9, SILL = 1.1;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (h: number) => { const m = Math.round((((h % 24) + 24) % 24) * 60); return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; };
const fmtEnd = (h: number) => (h >= 24 ? '24:00' : fmt(h));

function doy(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return 172;
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1;
}

function solar(s: SunPlan) {
  const n = doy(s.date);
  const dec = 23.44 * Math.sin(((360 / 365) * (284 + n)) * RAD);
  const B = ((360 / 365) * (n - 81)) * RAD;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const corr = (4 * (s.lon - 120) + eot) / 60;
  const H = 15 * (s.hour + corr - 12) * RAD, la = s.lat * RAD;
  const we = -Math.cos(dec) * Math.sin(H);
  const wu = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H);
  const ws = Math.sin(la) * Math.cos(dec) * Math.cos(H) - Math.cos(la) * Math.sin(dec);
  const th = s.north * RAD;
  return { x: we * Math.cos(th) + ws * Math.sin(th), y: wu, z: ws * Math.cos(th) - we * Math.sin(th), dec, corr };
}

export function sunAt(s: SunPlan): { x: number; y: number; z: number; alt: number; az: number; power: number; color: string } {
  const v = solar(s);
  const alt = Math.asin(clamp(v.y, -1, 1)) * DEG;
  const az = (((Math.atan2(v.x, -v.z) * DEG + s.north) % 360) + 360) % 360;
  if (v.y <= 0.002) return { x: v.x, y: v.y, z: v.z, alt, az, power: 0, color: '#334155' };
  let shade = false;
  if (s.obstacle > 0.5 && s.distance > 0.5 && v.z > 0.06) {
    const t = s.distance / v.z;
    shade = Math.abs(t * v.x) < s.distance + 6 && (s.floor - 1) * FL + SILL + t * v.y < s.obstacle;
  }
  const power = shade ? 0 : clamp(0.18 + 0.82 * Math.pow(v.y, 0.6), 0, 1);
  const k = clamp(alt / 55, 0, 1);
  const color = shade ? '#9aa7b8' : '#' + [255, Math.round(140 + 107 * k), Math.round(64 + 170 * k)].map((c) => c.toString(16).padStart(2, '0')).join('');
  return { x: v.x, y: v.y, z: v.z, alt, az, power, color };
}

type Seg = { a: number; b: number; st: 1 | 2 };

export function dayInfo(s: SunPlan) {
  const dir: Seg[] = [], shade: Seg[] = [], pts: { h: number; alt: number; az: number; st: 1 | 2 }[] = [];
  let cur: Seg | null = null, direct = 0;
  for (let i = 0; i <= 96; i++) {
    const h = i / 4, r = sunAt({ ...s, hour: h });
    const st: 0 | 1 | 2 = r.alt <= 0 ? 0 : r.power > 0 ? 1 : 2;
    if (!st) { cur = null; continue; }
    pts.push({ h, alt: r.alt, az: r.az - s.north, st });
    if (st === 1) direct += 0.25;
    if (cur && cur.st === st) cur.b = Math.min(24, h + 0.25);
    else { cur = { a: h, b: Math.min(24, h + 0.25), st }; (st === 1 ? dir : shade).push(cur); }
  }
  const { dec, corr } = solar({ ...s, hour: 12 });
  const cosH = -Math.tan(s.lat * RAD) * Math.tan(dec), ok = Math.abs(cosH) <= 1;
  const H0 = ok ? (Math.acos(cosH) * DEG) / 15 : 0;
  const polar = ok ? -1 : cosH < -1 ? 24 : 0;
  return { rise: ok ? 12 - H0 - corr : -1, set: ok ? 12 + H0 - corr : -1, polar, direct, dir, shade, pts };
}

const CITIES: [string, number, number][] = [['北京', 39.9, 116.41], ['上海', 31.23, 121.47], ['广州', 23.13, 113.26], ['深圳', 22.54, 114.06], ['武汉', 30.59, 114.3], ['成都', 30.57, 104.07], ['西安', 34.34, 108.94], ['哈尔滨', 45.8, 126.53]];

const CSS = `
.sol-wrap{width:356px;max-width:100%;box-sizing:border-box;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--ink);font:12px/1.55 system-ui,'PingFang SC',sans-serif}
.sol-head{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:700;margin-bottom:8px}
.sol-city{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:4px}
.sol-on{background:var(--tint)!important;border-color:#f59e0b!important;color:#b45309!important;font-weight:700}
.sol-row{display:flex;align-items:center;gap:6px;margin:5px 0}
.sol-row>span{flex:0 0 66px;display:flex;align-items:center;gap:3px;color:var(--sub)}
.sol-row input[type=range]{flex:1;min-width:0;height:16px;accent-color:#f59e0b}
.sol-row>b{flex:0 0 54px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.sol-num{flex:1;min-width:0;width:100%;height:24px;padding:0 5px;border:1px solid var(--line);border-radius:7px;background:var(--pale);color:var(--ink);font:inherit;box-sizing:border-box}
.sol-hr{height:1px;background:var(--line);margin:9px 0}
.sol-pair{display:flex;gap:8px;align-items:center}
.sol-side{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.sol-badge{padding:3px 7px;border-radius:8px;background:var(--soft);border:1px solid var(--line);color:var(--sub);font-size:11px;text-align:center;margin-bottom:2px}
.sol-lit{background:var(--tint);border-color:#fcd34d;color:#b45309;font-weight:600}
.sol-kv{display:flex;justify-content:space-between;gap:4px;color:var(--sub)}
.sol-kv i{font-style:normal}
.sol-kv b{color:var(--ink);font-weight:600;display:flex;align-items:center;gap:4px;font-variant-numeric:tabular-nums}
.sol-dot{display:inline-block;width:9px;height:9px;border-radius:50%;border:1px solid var(--line)}
.sol-vec{color:var(--sub);font-size:10px;word-break:break-all}
.sol-times{display:flex;justify-content:space-between;gap:6px;margin-top:8px;color:var(--sub)}
.sol-times>div{display:flex;align-items:center;gap:3px}
.sol-times b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}
.sol-seg{margin-top:5px;color:var(--ink)}
.sol-seg>span{display:inline-block;min-width:56px;color:var(--sub)}
.sol-note{margin-top:8px;color:var(--sub);font-size:10.5px;line-height:1.6}
`;

function Row(p: { label: string; min: number; max: number; step: number; value: number; text: string; on: (v: number) => void }) {
  return (
    <div className="sol-row"><span>{p.label}</span>
      <input type="range" min={p.min} max={p.max} step={p.step} value={p.value} onChange={(e) => p.on(Number(e.target.value))} />
      <b>{p.text}</b></div>
  );
}

export default function Solar({ value, onChange }: { value: SunPlan; onChange: (v: SunPlan) => void }) {
  const set = <K extends keyof SunPlan>(k: K, v: SunPlan[K]) => onChange({ ...value, [k]: v });
  const num = (s: string, dft: number) => { const n = parseFloat(s); return Number.isFinite(n) ? n : dft; };
  const now = useMemo(() => sunAt(value), [value]);
  const d = useMemo(() => dayInfo(value), [value]);
  const [cx, cy, RR] = [104, 112, 86];
  const px = (alt: number, az: number): [number, number] => { const r = ((90 - clamp(alt, 0, 90)) / 90) * RR, a = az * RAD; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r]; };
  const night = now.alt <= 0, dark = !night && now.power <= 0;
  const status = d.polar === 24 ? '极昼 · 全天有直射' : d.polar === 0 ? '极夜 · 无日出' : night ? '夜间 · 无直射' : dark ? '直射被南侧建筑遮挡' : '直射采光中';
  const [sx, sy] = px(now.alt, now.az - value.north);
  return (
    <div className="sol-wrap">
      <style>{CSS}</style>
      <div className="sol-head"><Sun size={16} color="#f59e0b" /> 日照 · 遮挡估算</div>
      <div className="sol-city">
        {CITIES.map(([n, la, lo]) => (
          <button key={n} type="button" className={'txt' + (Math.abs(la - value.lat) < 0.02 && Math.abs(lo - value.lon) < 0.02 ? ' sol-on' : '')} onClick={() => onChange({ ...value, lat: la, lon: lo })}>{n}</button>
        ))}
      </div>
      <div className="sol-row"><span><MapPin size={12} /> 纬度/经度</span>
        <input className="sol-num" type="number" step={0.01} value={value.lat} onChange={(e) => set('lat', num(e.target.value, value.lat))} />
        <input className="sol-num" type="number" step={0.01} value={value.lon} onChange={(e) => set('lon', num(e.target.value, value.lon))} /></div>
      <div className="sol-row"><span>日期</span>
        <input className="sol-num" type="date" value={value.date} onChange={(e) => set('date', e.target.value || value.date)} /></div>
      <Row label="时间" min={0} max={24} step={0.25} value={value.hour} text={value.hour >= 24 ? '24:00' : fmt(value.hour)} on={(v) => set('hour', v)} />
      <Row label="楼层" min={1} max={40} step={1} value={value.floor} text={`${value.floor} 层`} on={(v) => set('floor', v)} />
      <Row label="北向偏角" min={-90} max={90} step={5} value={value.north} text={`${value.north}°`} on={(v) => set('north', v)} />
      <Row label="南侧楼高" min={0} max={120} step={2} value={value.obstacle} text={value.obstacle > 0 ? `${value.obstacle} m` : '无'} on={(v) => set('obstacle', v)} />
      <Row label="楼间距" min={5} max={120} step={1} value={value.distance} text={`${value.distance} m`} on={(v) => set('distance', v)} />
      <div className="sol-hr" />
      <div className="sol-pair">
        <svg viewBox="0 0 208 220" width="200" height="212" role="img" aria-label="日弧图">
          <defs><radialGradient id="solSky" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stopColor="#fff7ed" /><stop offset="55%" stopColor="#fef3c7" /><stop offset="100%" stopColor="#dbeafe" />
          </radialGradient></defs>
          <circle cx={cx} cy={cy} r={RR} fill="url(#solSky)" stroke="var(--line)" />
          <circle cx={cx} cy={cy} r={RR / 2} fill="none" stroke="var(--line)" strokeDasharray="2 3" opacity="0.75" />
          <line x1={cx - RR} y1={cy} x2={cx + RR} y2={cy} stroke="var(--line)" strokeDasharray="2 4" />
          <line x1={cx} y1={cy - RR} x2={cx} y2={cy + RR} stroke="var(--line)" strokeDasharray="2 4" />
          {d.pts.map((p, i) => {
            const q = d.pts[i - 1];
            if (!q || p.h - q.h > 0.26) return null;
            const [x1, y1] = px(q.alt, q.az), [x2, y2] = px(p.alt, p.az);
            return <line key={p.h} x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.st === 1 ? '#f59e0b' : '#94a3b8'} strokeWidth={p.st === 1 ? 3 : 2} strokeLinecap="round" />;
          })}
          {!night && (<><line x1={cx} y1={cy} x2={sx} y2={sy} stroke={now.color} strokeWidth="1" opacity="0.7" />
            <circle cx={sx} cy={sy} r="9" fill={now.color} opacity="0.28" /><circle cx={sx} cy={sy} r="4.5" fill={now.color} stroke="#fff" strokeWidth="1.2" /></>)}
          <text x={cx} y={18} textAnchor="middle" fontSize="10" fill="var(--sub)">北</text>
          <text x={cx} y={217} textAnchor="middle" fontSize="10" fill="var(--sub)">南</text>
          <text x={199} y={cy + 4} textAnchor="middle" fontSize="10" fill="var(--sub)">东</text>
          <text x={9} y={cy + 4} textAnchor="middle" fontSize="10" fill="var(--sub)">西</text>
        </svg>
        <div className="sol-side">
          <div className={'sol-badge' + (dark || night ? '' : ' sol-lit')}>{status}</div>
          <div className="sol-kv"><i>太阳高度角</i><b>{now.alt.toFixed(1)}°</b></div>
          <div className="sol-kv"><i>方位角</i><b>{now.az.toFixed(0)}°</b></div>
          <div className="sol-kv"><i>光强</i><b>{Math.round(now.power * 100)}%</b></div>
          <div className="sol-kv"><i>光色</i><b><span className="sol-dot" style={{ background: now.color }} />{now.color}</b></div>
          <div className="sol-vec">平行光方向 ({now.x.toFixed(2)}, {now.y.toFixed(2)}, {now.z.toFixed(2)})</div>
        </div>
      </div>
      <div className="sol-times">
        <div><Sunrise size={13} /> 日出 <b>{d.polar === 24 ? '极昼' : d.polar === 0 ? '—' : fmt(d.rise)}</b></div>
        <div><Sunset size={13} /> 日落 <b>{d.polar === 24 ? '极昼' : d.polar === 0 ? '—' : fmt(d.set)}</b></div>
        <div><Building2 size={13} /> 直射 <b>{d.direct.toFixed(1)}h</b></div>
      </div>
      <div className="sol-seg"><span>直射时段</span>{d.dir.length ? d.dir.map((g) => `${fmt(g.a)}–${fmtEnd(g.b)}`).join('、') : '无'}</div>
      <div className="sol-seg"><span>遮挡时段</span>{d.shade.length ? d.shade.map((g) => `${fmt(g.a)}–${fmtEnd(g.b)}`).join('、') : '无'}</div>
      <div className="sol-note">
        近似范围：太阳位置用 NOAA 简化公式（忽略大气折射，误差约 ±10′；真太阳时按经度与均时差修正，钟表时按 UTC+8）；遮挡仅模拟户型南侧一栋等高、等宽板楼（宽约等于楼间距），按层高 2.9 m、视线高 1.1 m 判定，未计入阳台挑檐、玻璃反射、树木、周边多栋互相遮挡与云量天气；光强 0–1 为相对直射强度，供 DirectionalLight 调光与采光判断，非实测辐照度。
      </div>
    </div>
  );
}
