const COLORS = ['#ff5a6e', '#ffd35c', '#63d0f5', '#7be08a', '#ffffff', '#ff9d3c']
const LAUNCH_MS = 750

type Rocket = { x: number; y: number; targetY: number; speed: number; color: string }
type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string }

/** Canvas-ийн төвийг тойруулан салют буудна */
export function fireworks(canvas: HTMLCanvasElement, colors = COLORS) {
  const ctx = canvas.getContext('2d')!
  let frame = 0
  let last = 0
  let nextLaunch = 0
  let angle = -Math.PI / 2
  let rockets: Rocket[] = []
  let sparks: Spark[] = []

  function launch(w: number, h: number) {
    angle += 0.9 // дараагийн салют тойргийн дараагийн цэгт дэлбэрнэ
    const x = w / 2 + Math.cos(angle) * w * 0.38
    const y = h * 0.42 + Math.sin(angle) * h * 0.3
    rockets.push({ x, y: h, targetY: y, speed: (h - y) / 0.8, color: colors[Math.floor(Math.random() * colors.length)] })
  }

  function burst({ x, targetY, color }: Rocket, h: number) {
    for (let i = 0; i < 64; i++) {
      const direction = (i / 64) * Math.PI * 2
      const speed = h * (i % 2 ? 0.26 : 0.15) * (0.85 + Math.random() * 0.3)
      sparks.push({ x, y: targetY, vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed, life: 1, color: i % 2 ? color : '#fff3c4' })
    }
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const scale = Math.min(devicePixelRatio, 1.5)
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(2, h / 320)

    if (now > nextLaunch) {
      launch(w, h)
      nextLaunch = now + LAUNCH_MS
    }
    const line = (x1: number, y1: number, x2: number, y2: number, color: string, alpha: number) => {
      ctx.globalAlpha = alpha
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
    rockets = rockets.filter((r) => {
      r.y -= r.speed * dt
      if (r.y <= r.targetY) {
        burst(r, h)
        return false
      }
      line(r.x, r.y, r.x, r.y + h * 0.035, r.color, 0.8)
      return true
    })
    sparks = sparks.filter((s) => {
      s.life -= dt / 1.5
      if (s.life <= 0) return false
      const drag = 1 - 1.3 * dt
      s.vx *= drag
      s.vy = s.vy * drag + h * 0.09 * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      line(s.x - s.vx * 0.07, s.y - s.vy * 0.07, s.x, s.y, s.color, s.life)
      return true
    })
  }

  return {
    start() {
      if (frame || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      last = performance.now()
      frame = requestAnimationFrame(tick)
    },
    stop() {
      cancelAnimationFrame(frame)
      frame = 0
      rockets = []
      sparks = []
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    },
  }
}
