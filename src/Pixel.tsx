import { useEffect, useState, useRef } from 'react'
export type Gaze = { x: number; y: number }

export function Field({ active, paused }: { active: boolean; paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const power = useRef(0)
  useEffect(() => {
    power.current = active ? 1 : 0
  }, [active])
  useEffect(() => {
    const c = canvas.current!,
      ctx = c.getContext('2d')!
    if (paused) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let w = 0,
      h = 0,
      frame = 0,
      last = -100,
      intensity = 0
    const stars = Array.from({ length: 240 }, () => [
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random() * 6,
    ])
    function size() {
      w = c.clientWidth
      h = c.clientHeight
      const d = Math.min(devicePixelRatio, 1.75)
      c.width = w * d
      c.height = h * d
      ctx.setTransform(d, 0, 0, d, 0, 0)
      if (motion.matches) paint(0)
    }
    function paint(time: number) {
      if (!motion.matches && !document.hidden) frame = requestAnimationFrame(paint)
      if (!w || !h || (time && time - last < (power.current ? 32 : 65))) return
      last = time
      const t = time * 0.00042
      intensity += 0.07 * (power.current - intensity)
      ctx.clearRect(0, 0, w, h)
      for (const [x, y, r, p] of stars) {
        ctx.fillStyle = 'rgba(148,229,255,' + (0.22 + 0.18 * Math.sin(t * 2 + p) + r * 0.21) + ')'
        ctx.fillRect(x * w, (y * h - ((t * (3 + r * 6)) % h) + h) % h, 1 + r, 1 + r)
      }
      const grad = ctx.createLinearGradient(0, 0, w, 0)
      grad.addColorStop(0, '#42f7e5')
      grad.addColorStop(0.32, '#388efe')
      grad.addColorStop(0.52, '#275ca6')
      grad.addColorStop(0.73, '#636ffc')
      grad.addColorStop(1, '#a487ff')
      ctx.strokeStyle = grad
      ctx.fillStyle = grad
      const steps = Math.min(220, Math.ceil(w / 6))
      for (let layer = 0; layer < 2; layer++) {
        for (let n = 0; n < 44; n++) {
          const k = n / 43,
            offset = k - 0.5
          ctx.beginPath()
          for (let i = 0; i <= steps; i++) {
            const u = i / steps,
              x = u * w
            const side = Math.abs(2 * u - 1)
            const y =
              h *
              (0.69 -
                0.12 * side +
                0.05 * layer +
                (Math.sin(u * 8.5 + t * 0.67 + layer * 1.8 + k * 1.7) +
                  Math.sin(u * 15 - t * 0.9 + layer * 0.7 - k) * 0.4) *
                  (0.025 + 0.099 * side ** 1.6) +
                offset * (0.05 + side * 0.155) * Math.cos(u * 11 + t * 0.7 + layer) +
                0.022 * intensity * Math.sin(u * 29 + t * 8))
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
            if (i % 2 === 0 && n % 2 === 0) {
              ctx.globalAlpha =
                (0.11 + side ** 1.4 * 0.51) * (0.8 + 0.2 * Math.cos(t * 3 + u * 16 + k * 3))
              ctx.fillRect(x, y, side * 1.25 + 0.75, side * 1.25 + 0.75)
            }
          }
          ctx.lineWidth = n % 11 === 0 ? 1 : 0.62
          ctx.globalAlpha =
            (0.035 + 0.13 * Math.pow(Math.cos(k * 4 + layer), 4)) * (layer ? 0.8 : 1)
          ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
    }
    function resume() {
      cancelAnimationFrame(frame)
      if (!document.hidden) paint(0)
    }
    motion.addEventListener('change', resume)
    document.addEventListener('visibilitychange', resume)
    const resize = new ResizeObserver(size)
    resize.observe(c)
    if (!motion.matches) frame = requestAnimationFrame(paint)
    return () => {
      motion.removeEventListener('change', resume)
      document.removeEventListener('visibilitychange', resume)
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [paused])
  return <canvas ref={canvas} className="light-field" aria-hidden="true" />
}
const eyes = {
  idle: ['01110', '11111', '11111', '11111', '11111', '11111', '11111', '01110'],
  happy: ['0011100', '0111110', '1100011', '1100011'],
  ask: ['0011100', '0111110', '1111111', '1111111', '1111111', '0111110', '0011100'],
  sleep: ['1100011', '0111110', '0011100'],
  wink: ['110000', '011100', '001111', '011100', '110000'],
  love: ['0110110', '1111111', '1111111', '1111111', '0111110', '0011100', '0001000'],
  thinking: ['11111', '11111'],
  star: ['0001000', '0011100', '0111110', '1111111', '0111110', '0011100', '0001000'],
}
const faces = ['idle', 'happy', 'wink', 'love', 'star', 'sleep'] as const
function Matrix({
  pattern,
  x,
  y,
  color,
}: {
  pattern: string[]
  x: number
  y: number
  color?: string
}) {
  return (
    <g
      fill={color || 'currentColor'}
      transform={'translate(' + (x - pattern[0].length / 2) + ' ' + (y - pattern.length / 2) + ')'}
    >
      {pattern.map((row, r) =>
        [...row].map(
          (v, c) => v === '1' && <rect key={c} x={c} y={r} width=".95" height=".95" rx=".09" />,
        ),
      )}
    </g>
  )
}
export function Pixel({ mood, gaze, tap }: { mood: string; gaze: Gaze | null; tap: () => void }) {
  const [mouse, move] = useState({ x: 0, y: 0 })
  const [idx, next] = useState(0)
  const [idle, idleTo] = useState(0)
  useEffect(() => {
    const handle = (e: PointerEvent) =>
      move({
        x: Math.round((4 * e.clientX) / innerWidth - 2),
        y: Math.round((2 * e.clientY) / innerHeight - 1),
      })
    window.addEventListener('pointermove', handle)
    let timer = 0
    const loop = setInterval(() => {
      idleTo(1 + Math.floor(Math.random() * 4))
      timer = window.setTimeout(() => idleTo(0), 2100)
    }, 13500)
    return () => {
      window.removeEventListener('pointermove', handle)
      clearInterval(loop)
      clearTimeout(timer)
    }
  }, [])
  const look = gaze || mouse
  const face =
    mood === 'happy'
      ? faces[idx]
      : mood === 'idle'
        ? faces[idle]
        : mood === 'talk' || mood === 'listen'
          ? 'idle'
          : (mood as keyof typeof eyes)
  return (
    <button
      className={'sprite ' + mood}
      aria-label="摸摸小栖"
      onClick={() => {
        next((idx % 5) + 1)
        tap()
      }}
    >
      <svg viewBox="0 0 42 18" aria-hidden="true">
        <g transform={'translate(' + look.x * 0.55 + ' ' + look.y * 0.45 + ')'}>
          <g className="eyes" style={{ color: face === 'love' ? '#ffa2c7' : '#80ffeb' }}>
            <Matrix x={9} y={7} pattern={eyes[face]} />
            <Matrix x={33} y={7} pattern={face === 'wink' ? eyes.idle : eyes[face]} />
          </g>
          <g className="mouth">
            <Matrix
              x={21}
              y={12}
              pattern={
                face === 'sleep' || face === 'thinking'
                  ? ['11111']
                  : face === 'ask'
                    ? ['01110', '11011', '11011', '01110']
                    : face === 'happy' || face === 'love'
                      ? ['111111111', '111111111', '011111110', '001111100']
                      : ['110000011', '111000111', '011111110', '001111100']
              }
            />
          </g>
          <g className="cheeks">
            <Matrix x={6} y={13.5} pattern={['11111', '11111']} />
            <Matrix x={36} y={13.5} pattern={['11111', '11111']} />
          </g>
        </g>
      </svg>
      {face === 'sleep' && <span className="love">z Z</span>}
    </button>
  )
}
