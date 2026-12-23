import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Fireworks } from '../../components/Fireworks'
import { messageOf } from '../../lib/api'
import type { Sound } from '../../lib/sound'
import type { Draw, Winner } from '../../lib/types'

const WINDUP_MS = 900
const SETTLE_MS = 400
const CELEBRATE_MS = 9000
const COLORS = [['#b01630', '#fff'], ['#f7b733', '#10263a'], ['#12304c', '#fff'], ['#1f7a4d', '#fff'], ['#f2f7fb', '#a91d32']]
const RADIUS = 452
const SHUFFLE_MS = 700 // хэсгүүд энэ хугацаа тутам бүгд байраа солино
const SETTLE_SHUFFLE_MS = 1200

type Action = (method: string, path: string, body?: unknown) => Promise<void>
type Side = { name: 'intro'; poolSize: number } | { name: 'shuffling' } | { name: 'spinning' } | { name: 'winner'; winner: Winner; isLive: boolean }

const stepOf = (segments: number[]) => 360 / Math.max(segments.length, 1)
/** Fisher–Yates: бүх хэсгийг санамсаргүй шинэ байранд оруулна, дараалал бүр ижил магадлалтай */
function shuffle(list: number[]) {
  const next = [...list]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[next[i], next[j]] = [next[j], next[i]]
  }
  return next
}
// Сүүлийн хэсэг эхнийхтэйгээ ижил өнгөтэй хөршлөхгүй
const colorAt = (i: number, n: number) => COLORS[i === n - 1 && n % COLORS.length === 1 ? 2 : i % COLORS.length]
const point = (deg: number, radius: number) => {
  const a = ((deg - 90) * Math.PI) / 180
  return [500 + radius * Math.cos(a), 500 + radius * Math.sin(a)]
}

export function PrizeWheel({ draw, sound, onAction }: { draw?: Draw; sound: Sound | null; onAction?: Action }) {
  const [segments, setSegments] = useState<number[]>([])
  const [side, setSide] = useState<Side | null>(null)
  const [isCelebrating, setIsCelebrating] = useState(false)
  const [isMixing, setIsMixing] = useState(false)
  const rotor = useRef<SVGGElement>(null)
  const pointer = useRef<SVGSVGElement>(null)
  const angle = useRef(0)
  const spinFrame = useRef(0)
  const shownKey = useRef('')
  const newestDrawId = useRef(0)

  function setAngle(value: number) {
    angle.current = value
    rotor.current?.setAttribute('transform', `rotate(${value} 500 500)`)
  }

  function kickPointer() {
    pointer.current?.animate([{ transform: 'rotate(-24deg)' }, { transform: 'rotate(0)' }], { duration: 160, easing: 'ease-out' })
    sound?.tick()
  }

  /** Ухрааж аваад хурдтай эргэж, аажмаар удааширч азтан дээр зогсоно */
  function spin(winner: Winner & { segments: number[] }, spinMs: number) {
    const step = stepOf(winner.segments)
    const segmentAt = (value: number) => Math.round(-value / step)
    // Хэсгийн голд биш, бага зэрэг хажуу тийш зогсоно. Ганц хэсэгтэй бол яг заагч дээр.
    const target = -winner.segments.indexOf(winner.number) * step + (winner.segments.length > 1 ? (Math.random() - 0.5) * step * 0.6 : 0)
    const from = angle.current
    const turns = 7 + Math.floor(spinMs / 6000)
    const end = from + 360 * turns + ((((target - from) % 360) + 360) % 360)
    const mainMs = spinMs - WINDUP_MS - SETTLE_MS
    let start: number | null = null
    let lastSegment = segmentAt(from)
    let lastKick = 0
    setSide({ name: 'spinning' })

    const frame = (now: number) => {
      start ??= now
      const t = now - start
      if (t < WINDUP_MS) setAngle(from - 18 * Math.sin(((t / WINDUP_MS) * Math.PI) / 2) ** 2)
      else {
        const x = Math.min(1, (t - WINDUP_MS) / mainMs)
        setAngle(from - 18 + (end - from + 18) * (1 - (1 - x) ** 4))
      }
      const segment = segmentAt(angle.current)
      if (segment !== lastSegment && now - lastKick > 40) {
        lastSegment = segment
        lastKick = now
        kickPointer()
      }
      if (t < WINDUP_MS + mainMs) {
        spinFrame.current = requestAnimationFrame(frame)
        return
      }
      setAngle(end % 360)
      setSide({ name: 'winner', winner, isLive: true })
      setIsCelebrating(true)
      sound?.reveal()
    }
    spinFrame.current = requestAnimationFrame(frame)
  }

  useEffect(() => {
    if (!draw) return
    // Хассан азтан дахин харагдахгүй: зөвхөн хамгийн сүүлийн шинэ тодруулгыг харуулна
    const latest = draw.current && draw.current.id >= newestDrawId.current ? draw.current : null
    if (latest) newestDrawId.current = latest.id
    // Азтан тодорсны дараа хольж эхэлбэл азтныг биш, хүрдийг харуулна
    const current = draw.shuffled ? null : latest
    const key = current ? `draw:${current.id}` : `pool:${draw.pool.join()}:${draw.shuffling}`
    if (key === shownKey.current) return
    const isFirst = !shownKey.current
    shownKey.current = key
    cancelAnimationFrame(spinFrame.current)
    if (!isFirst) sound?.hush()
    setIsCelebrating(false)
    setSegments(current ? current.segments : draw.pool)
    if (!current) return setSide(draw.shuffling ? { name: 'shuffling' } : { name: 'intro', poolSize: draw.pool.length })
    // Хуудсыг дахин ачаалсан бол эргүүлэхгүй, азтан дээр шууд зогсооно
    if (!isFirst && current.ageMs < draw.spinMs) return spin(current, draw.spinMs - current.ageMs)
    setAngle(-current.segments.indexOf(current.number) * stepOf(current.segments))
    setSide({ name: 'winner', winner: current, isLive: false })
  }, [draw])

  useEffect(() => () => cancelAnimationFrame(spinFrame.current), [])

  // Холиж байх үед дугаарууд байраа сольсоор байна. Зогсоход серверийн сонгосон дараалал руу гулсаж очно.
  const isShuffling = side?.name === 'shuffling'
  useEffect(() => {
    if (!isShuffling) return
    setIsMixing(true)
    const timer = setInterval(() => {
      setSegments(shuffle)
      sound?.tick()
    }, SHUFFLE_MS)
    return () => clearInterval(timer)
  }, [isShuffling, sound])
  useEffect(() => {
    if (isShuffling || !isMixing) return
    const timer = setTimeout(() => setIsMixing(false), SETTLE_SHUFFLE_MS)
    return () => clearTimeout(timer)
  }, [isShuffling, isMixing])

  useEffect(() => {
    if (!isCelebrating) return
    const timer = setTimeout(() => setIsCelebrating(false), CELEBRATE_MS)
    return () => clearTimeout(timer)
  }, [isCelebrating])

  return (
    <section className="draw">
      <Fireworks active={isCelebrating} />
      <div className={`draw-wheel${isMixing ? ' mixing' : ''}${isShuffling ? ' shuffling' : ''}`}>
        <svg ref={pointer} className="pointer" viewBox="0 0 100 130" aria-hidden="true">
          <defs><linearGradient id="pointer-gold" x1="0" x2="1"><stop offset="0" stopColor="#b97f17" /><stop offset=".45" stopColor="#ffe08a" /><stop offset="1" stopColor="#c98d1e" /></linearGradient></defs>
          <path d="M50 128 L14 44 A40 40 0 1 1 86 44 Z" fill="url(#pointer-gold)" stroke="#7a5208" strokeWidth="3" />
          <circle cx="50" cy="40" r="15" fill="#d8344d" stroke="#fff3c4" strokeWidth="4" />
        </svg>
        <svg className="wheel" viewBox="0 0 1000 1000" aria-hidden="true">
          <defs>
            <radialGradient id="rim"><stop offset=".88" stopColor="#7a5208" /><stop offset=".94" stopColor="#ffe08a" /><stop offset="1" stopColor="#b97f17" /></radialGradient>
            <radialGradient id="shine" cx=".35" cy=".3"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /></radialGradient>
          </defs>
          <circle cx="500" cy="500" r="500" fill="url(#rim)" />
          <circle cx="500" cy="500" r="462" fill="#5c0c1a" />
          {/* transform-ийг React биш setAngle кадр бүрт өөрчилнө */}
          <g ref={rotor} className="rotor">
            <Segments numbers={segments} winner={side?.name === 'winner' ? side.winner.number : null} />
          </g>
          <circle cx="500" cy="500" r={RADIUS} fill="url(#shine)" pointerEvents="none" />
          <Bulbs />
          <circle cx="500" cy="500" r="104" fill="#f2f7fb" stroke="#e6b43c" strokeWidth="14" />
          <image href="/logo-mark.png" x="432" y="432" width="136" height="136" />
        </svg>
      </div>
      <div className="draw-side">
        {side && <SideView side={side} />}
        {/* Тайзан дээрээс холиж, эргүүлнэ. Эргэж байхад болон азтныг тодруулж байхад товч гарахгүй. */}
        {onAction && draw && side && side.name !== 'spinning' && !isCelebrating && (
          <DrawButtons shuffling={draw.shuffling} poolSize={draw.pool.length} onAction={onAction} />
        )}
      </div>
    </section>
  )
}

/** Дугаар бүр өнгөт хэсэгтэйгээ хамт нэг хэсэг, 0 градус нь дээд заагч. Холиход хэсэг бүхэлдээ шинэ байр руугаа гулсана. */
const Segments = memo(function Segments({ numbers, winner }: { numbers: number[]; winner: number | null }) {
  // Дэлгэцэнд гарсан өнцгүүд: render цэвэр байхын тулд зөвхөн гарсны дараа шинэчилнэ
  const shown = useRef(new Map<number, number>())
  const angles = new Map<number, number>()
  useLayoutEffect(() => {
    shown.current = angles
  })
  const n = numbers.length
  const step = stepOf(numbers)
  const font = Math.min(70, Math.max(16, ((2 * Math.PI * 380) / Math.max(n, 1)) * 0.62))
  const [x1, y1] = point(-step / 2, RADIUS)
  const [x2, y2] = point(step / 2, RADIUS)
  // Өнгө дугаартаа хадгалагдана: холиход хэсэг өнгөтэйгээ хамт явна
  const sorted = [...numbers].sort((a, b) => a - b)
  return numbers.map((number, i) => {
    const [fill, ink] = colorAt(sorted.indexOf(number), n)
    // Шинэ байр руугаа ойрын замаар эргэнэ
    const previous = shown.current.get(number) ?? i * step
    const angle = i * step + 360 * Math.round((previous - i * step) / 360)
    angles.set(number, angle)
    const moved = Math.abs(angle - previous) > 0.01
    return (
      <g key={number} className={number === winner ? 'segment win' : 'segment'} style={{ transform: `rotate(${angle}deg)` }}>
        {/* Байр бүрт шинэ key: дараалан хөдөлсөн ч хөөрөх animation дахин эхэлнэ */}
        <g key={angle} className={moved ? 'hop' : undefined}>
          {n === 1
            ? <circle cx="500" cy="500" r={RADIUS} fill={fill} />
            : <path d={`M500 500 L${x1} ${y1} A${RADIUS} ${RADIUS} 0 ${step > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={fill} />}
          <text x="500" y={500 - RADIUS + 24 + font * 0.8} fill={ink} fontSize={font} textAnchor="middle">{number}</text>
        </g>
      </g>
    )
  })
})

const Bulbs = memo(function Bulbs() {
  return Array.from({ length: 36 }, (_, i) => {
    const [x, y] = point(i * 10, 478)
    return <circle key={i} className={i % 2 ? 'bulb odd' : 'bulb'} cx={x} cy={y} r="9" />
  })
})

function DrawButtons({ shuffling, poolSize, onAction }: { shuffling: boolean; poolSize: number; onAction: Action }) {
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 5000)
    return () => clearTimeout(timer)
  }, [error])
  async function press(method: string, path: string, body?: unknown) {
    setIsBusy(true)
    setError('')
    try {
      await onAction(method, path, body)
    } catch (e) {
      // Жишээ нь удирдлагаас хольж эхэлсэн бол яагаад эргэхгүй байгааг тайзан дээр хэлнэ
      setError(messageOf(e))
    }
    setIsBusy(false)
  }
  return (
    <>
      <div className="draw-buttons">
        {shuffling
          ? <button className="primary" disabled={isBusy} onClick={() => press('PUT', '/admin/draws/shuffle', { active: false })}>Зогсоох</button>
          : <>
              <button className="draw-shuffle" disabled={isBusy || poolSize < 2} onClick={() => press('PUT', '/admin/draws/shuffle', { active: true })}>Холих</button>
              <button className="primary" disabled={isBusy || !poolSize} onClick={() => press('POST', '/admin/draws')}>Эргүүлэх</button>
            </>}
      </div>
      <p className="draw-error" role="alert">{error}</p>
    </>
  )
}

function SideView({ side }: { side: Side }) {
  if (side.name === 'winner') {
    const { winner, isLive } = side
    return (
      <div key={winner.id} className={isLive ? 'draw-winner pop' : 'draw-winner'}>
        <p className="draw-label">Азтан</p>
        <b className="draw-number">{winner.number}</b>
        <h2>{winner.name}</h2>
        <p className="draw-table">{winner.table}-р ширээ</p>
      </div>
    )
  }
  const note = side.name === 'spinning' ? 'Хүрд эргэж байна…'
    : side.name === 'shuffling' ? 'Дугаарууд холилдож байна…'
    : side.poolSize ? `Хүрдэн дээр ${side.poolSize} дугаар байна` : 'Сугалаа авсан хүн алга'
  return <><h1>Сугалааны азтан</h1><p className="draw-note">{note}</p></>
}
