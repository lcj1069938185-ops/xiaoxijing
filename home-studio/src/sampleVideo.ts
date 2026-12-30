type Feat = { hist: Float32Array; bits: Uint8Array; sharp: number; expo: number; contrast: number; q: number };
const W = 32, H = 18, SEEK_MS = 4000, LOAD_MS = 9000;
function clamp01(n: number): number { return Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0)); }
function abortError(): DOMException { return new DOMException('视频采集已取消', 'AbortError'); }
function ensure(signal?: AbortSignal): void { if (signal?.aborted) throw abortError(); }
function features(px: Uint8ClampedArray): Feat {
  const g = new Float32Array(W * H), hist = new Float32Array(16); let sum = 0, sq = 0;
  for (let i = 0, j = 0; i < W * H; i++, j += 4) { const y = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; g[i] = y; sum += y; sq += y * y; hist[Math.min(15, y >> 4)]++; }
  for (let i = 0; i < 16; i++) hist[i] /= W * H;
  const mean = sum / (W * H), std = Math.sqrt(Math.max(0, sq / (W * H) - mean * mean)); let s = 0, s2 = 0, c = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W]; s += l; s2 += l * l; c++; }
  const sharp = Math.log1p(Math.max(0, s2 / c - (s / c) ** 2)), blk: number[] = [];
  for (let by = 0; by < 8; by++) { const y0 = Math.round(by * H / 8), y1 = Math.round((by + 1) * H / 8); for (let bx = 0; bx < 8; bx++) { let a = 0; for (let y = y0; y < y1; y++) for (let x = bx * 4; x < bx * 4 + 4; x++) a += g[y * W + x]; blk.push(a / ((y1 - y0) * 4)); } }
  const avg = blk.reduce((a, b) => a + b, 0) / 64, bits = new Uint8Array(64); for (let i = 0; i < 64; i++) bits[i] = blk[i] >= avg ? 1 : 0;
  return { hist, bits, sharp, expo: Math.max(0, 1 - Math.abs(mean - 128) / 128), contrast: Math.min(1, std / 64), q: 0 };
}
function hdist(a: Feat, b: Feat): number { let s = 0; for (let i = 0; i < 16; i++) s += Math.abs(a.hist[i] - b.hist[i]); return s * 0.5; }
function pdist(a: Feat, b: Feat): number { let s = 0; for (let i = 0; i < 64; i++) s += a.bits[i] ^ b.bits[i]; return s / 64; }
function vdist(a: Feat, b: Feat): number { return 0.55 * hdist(a, b) + 0.45 * pdist(a, b); }
export function selectFrames(samples: Uint8ClampedArray[], count: number): number[] {
  const n = samples.length, k = Math.min(n, Math.max(0, Math.floor(count) || 0));
  if (!n || !k) return [];
  const fs = samples.map(features), top = Math.max(1e-6, ...fs.map(f => f.sharp));
  for (const f of fs) f.q = 0.6 * f.sharp / top + 0.25 * f.expo + 0.15 * f.contrast;
  let best = 0, motion = 0;
  for (let i = 1; i < n; i++) { if (fs[i].q > fs[best].q) best = i; motion = Math.max(motion, vdist(fs[i - 1], fs[i])); }
  if (k === 1 || (n > 1 && motion < 0.02)) return [best];
  const scene = new Int32Array(n), span = Math.max(1, n - 1);
  for (let i = 1; i < n; i++) { const h = hdist(fs[i - 1], fs[i]), p = pdist(fs[i - 1], fs[i]); scene[i] = scene[i - 1] + (((h > 0.32 && p > 0.18) || h > 0.52 || (p > 0.4 && h > 0.2)) ? 1 : 0); }
  const sep = Math.min(0.055, Math.max(0.016, motion * 0.3)), chosen: number[] = [], near = new Float64Array(n).fill(Infinity);
  const used = new Uint8Array(n), seen = new Uint8Array(scene[n - 1] + 1);
  while (chosen.length < k) {
    let pick = -1, topScore = -Infinity;
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      let score = fs[i].q;
      if (chosen.length) {
        if (near[i] < sep) continue;
        let mt = 1; for (const s of chosen) mt = Math.min(mt, Math.abs(i - s) / span);
        score = near[i] * 0.72 + Math.min(1, mt / 0.18) * 0.14 + fs[i].q * 0.08 + (seen[scene[i]] ? 0 : 0.16);
      }
      if (score > topScore) { topScore = score; pick = i; }
    }
    if (pick < 0) break;
    chosen.push(pick); used[pick] = 1; seen[scene[pick]] = 1;
    for (let i = 0; i < n; i++) near[i] = Math.min(near[i], vdist(fs[pick], fs[i]));
  }
  return chosen.sort((a, b) => a - b);
}
function waitFor(v: HTMLVideoElement, ev: string, signal: AbortSignal | undefined, ms: number, msg: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let done = false, timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (err?: Error) => { if (done) return; done = true; if (timer !== undefined) clearTimeout(timer); v.removeEventListener(ev, onEv); v.removeEventListener('error', onErr); signal?.removeEventListener('abort', onAbort); err ? reject(err) : resolve(); };
    const onEv = () => finish(), onErr = () => finish(new Error('视频解码失败，请确认文件可正常播放')), onAbort = () => finish(abortError());
    timer = setTimeout(() => finish(new Error(msg)), ms);
    v.addEventListener(ev, onEv, { once: true }); v.addEventListener('error', onErr, { once: true }); signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) finish(abortError());
  });
}
async function seekTo(v: HTMLVideoElement, t: number, signal?: AbortSignal): Promise<void> {
  ensure(signal);
  const end = Number.isFinite(v.duration) ? Math.max(0, v.duration - 0.005) : t, target = Math.max(0, Math.min(t, end));
  if (!v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - target) < 0.002) return;
  await new Promise<void>((resolve, reject) => {
    let done = false, timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (err?: Error) => { if (done) return; done = true; if (timer !== undefined) clearTimeout(timer); v.removeEventListener('seeked', onSeeked); v.removeEventListener('error', onErr); signal?.removeEventListener('abort', onAbort); err ? reject(err) : resolve(); };
    const onSeeked = () => { if (!v.seeking && Math.abs(v.currentTime - target) <= 0.1) finish(); };
    const onErr = () => finish(new Error('视频跳转解码失败')), onAbort = () => finish(abortError());
    timer = setTimeout(() => finish(new Error('视频跳转超时，请重试')), SEEK_MS);
    v.addEventListener('seeked', onSeeked); v.addEventListener('error', onErr, { once: true }); signal?.addEventListener('abort', onAbort, { once: true });
    try { v.currentTime = target; } catch { finish(new Error('视频不支持跳转播放')); }
    if (signal?.aborted) finish(abortError());
  });
  if (v.readyState < 2) await waitFor(v, 'loadeddata', signal, SEEK_MS, '视频画面解码超时');
}
async function getDuration(v: HTMLVideoElement, signal?: AbortSignal): Promise<number> {
  const read = (): number => {
    if (Number.isFinite(v.duration) && v.duration > 0.01) return v.duration;
    for (let i = 0; i < v.seekable.length; i++) { const e = v.seekable.end(i); if (Number.isFinite(e) && e > 0.01) return e; }
    return NaN;
  };
  let d = read(); if (!Number.isNaN(d)) return d;
  await new Promise<void>((resolve) => {
    let done = false, timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => { if (done) return; done = true; if (timer !== undefined) clearTimeout(timer); v.removeEventListener('durationchange', onDur); v.removeEventListener('timeupdate', onDur); v.removeEventListener('seeked', onDur); signal?.removeEventListener('abort', finish); resolve(); };
    const onDur = () => { if (!Number.isNaN(read())) finish(); };
    timer = setTimeout(finish, 2800);
    v.addEventListener('durationchange', onDur); v.addEventListener('timeupdate', onDur); v.addEventListener('seeked', onDur); signal?.addEventListener('abort', finish, { once: true });
    try { v.currentTime = 1e101; } catch { finish(); }
    if (signal?.aborted) finish();
  });
  ensure(signal); d = read(); if (Number.isNaN(d)) return NaN;
  try { await seekTo(v, Math.min(0.05, d * 0.1), signal); } catch { ensure(signal); }
  return d;
}
function encodeFrame(v: HTMLVideoElement, maxSide: number, c: HTMLCanvasElement): string {
  const vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !vh) throw new Error('视频画面尺寸无效，无法导出');
  const scale = Math.min(1, maxSide / Math.max(vw, vh)), w = Math.max(1, Math.round(vw * scale)), h = Math.max(1, Math.round(vh * scale));
  if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
  const ctx = c.getContext('2d'); if (!ctx) throw new Error('浏览器不支持画面导出');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(v, 0, 0, w, h);
  let data = ''; try { data = c.toDataURL('image/jpeg', 0.86); } catch { throw new Error('视频帧导出失败，请重试'); }
  if (!data.startsWith('data:image/jpeg')) throw new Error('视频帧导出失败，请重试');
  return data;
}
export async function sampleVideo(file: File, max: number, limit: number, signal?: AbortSignal, progress?: (ratio: number) => void): Promise<string[]> {
  ensure(signal);
  const report = (r: number): void => { if (progress) { try { progress(clamp01(r)); } catch { /* 忽略进度回调异常 */ } } };
  report(0);
  const cap = Math.max(0, Math.min(16, Math.floor(limit) || 0)), maxSide = Math.max(2, Math.min(1080, Math.floor(max) || 1080));
  if (cap === 0) return [];
  if (!file || file.size === 0) throw new Error('视频文件为空，无法采集');
  const video = document.createElement('video'), thumb = document.createElement('canvas'), out = document.createElement('canvas');
  thumb.width = W; thumb.height = H; let url = '', dead = false;
  const cleanup = (): void => {
    if (dead) return; dead = true;
    try { video.pause(); } catch { /* 已暂停 */ }
    video.removeAttribute('src'); try { video.load(); } catch { /* 释放解码器 */ }
    video.remove(); if (url) URL.revokeObjectURL(url); thumb.width = thumb.height = 0; out.width = out.height = 0;
  };
  try {
    url = URL.createObjectURL(file);
    video.muted = true; video.playsInline = true; video.preload = 'auto'; video.setAttribute('playsinline', ''); video.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
    document.documentElement.appendChild(video); video.src = url;
    await waitFor(video, 'loadedmetadata', signal, LOAD_MS, '视频加载超时，请确认文件可正常播放'); ensure(signal);
    if (video.readyState < 2) await waitFor(video, 'loadeddata', signal, LOAD_MS, '视频首帧解码超时，请更换视频后重试');
    ensure(signal);
    const duration = await getDuration(video, signal);
    if (!Number.isFinite(duration) || duration <= 0) {
      try { await seekTo(video, 0, signal); } catch { ensure(signal); }
      const one = encodeFrame(video, maxSide, out); report(1); ensure(signal); return [one];
    }
    const n = Math.min(64, Math.max(4, Math.ceil(duration * 2))), hi = Math.max(0, duration - Math.min(0.05, duration * 0.02));
    const tctx = thumb.getContext('2d', { willReadFrequently: true }); if (!tctx) throw new Error('浏览器不支持视频画面分析');
    tctx.imageSmoothingEnabled = true; tctx.imageSmoothingQuality = 'medium';
    const samples: Uint8ClampedArray[] = [], times: number[] = []; let fails = 0;
    for (let i = 0; i < n; i++) {
      ensure(signal);
      const t = Math.min(hi, duration * (i + 0.5) / n);
      try {
        await seekTo(video, t, signal); ensure(signal);
        tctx.drawImage(video, 0, 0, W, H);
        samples.push(new Uint8ClampedArray(tctx.getImageData(0, 0, W, H).data)); times.push(t); fails = 0;
      } catch (e) {
        if (signal?.aborted) throw abortError();
        if (++fails >= 4) break;
      }
      report(0.05 + 0.7 * (i + 1) / n);
    }
    ensure(signal);
    if (!samples.length) throw new Error('未能读取视频画面，请确认文件可正常解码');
    let want = cap; if (duration <= 5) want = Math.min(want, 4);
    const picked = selectFrames(samples, want);
    if (!picked.length) throw new Error('未能选出有效画面，请更换视频后重试');
    const result: string[] = [];
    for (let j = 0; j < picked.length; j++) {
      ensure(signal);
      try { await seekTo(video, times[picked[j]], signal); ensure(signal); result.push(encodeFrame(video, maxSide, out)); } catch { if (signal?.aborted) throw abortError(); }
      report(0.78 + 0.22 * (j + 1) / picked.length);
    }
    if (!result.length) throw new Error('视频帧导出失败，请重试');
    report(1); ensure(signal); return result;
  } catch (e) {
    if (signal?.aborted) throw abortError();
    if (e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)) throw e;
    throw new Error('视频采集失败，请更换可正常播放的视频后重试');
  } finally { cleanup(); }
}
