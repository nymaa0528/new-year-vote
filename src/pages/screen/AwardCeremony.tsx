import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { Fireworks } from '../../components/Fireworks'
import { placedResults } from '../../lib/podium'
import type { Sound } from '../../lib/sound'
import type { AdminState, Place, Question, Result } from '../../lib/types'
import { Trophy } from './Trophy'

// Нэр дэвшигч бүр: хар дэлгэц дээр алтан нэр → налуу алтан зурвас шүүрдээд бүтэн дэлгэцээр зураг → алга ташилт.
// Дараа нь бүгдийг налуу алтан хүрээнд хамт харуулна. Ялагчийн хүрээ цагаанаар гэрэлтээд, ялагч бүтэн дэлгэцээр гарна.
const NAME_MS = 1900 // хар дэлгэц дээр нэр харагдах хугацаа
const PHOTO_MS = 4600 // зураг шүүрдэж гарснаас дараагийн нэр хүртэл
const PICK_MS = 1600 // ялагчийн хүрээ гэрэлтээд бүтэн дэлгэц рүү шилжих хүртэл
const GOLD = ['#fff3c4', '#ffe08a', '#f0b93a', '#d9ad48', '#ffffff']

type Phase =
  | { name: 'title'; question: Question }
  | { name: 'nominee'; question: Question; index: number; hasPhoto: boolean }
  | { name: 'board'; question: Question; isInstant: boolean; isPicked: boolean }
  | { name: 'winner'; question: Question; isLive: boolean }
  | { name: 'podium'; question: Question; place: Place; isLive: boolean }

const awardOf = (q: Question) => q.title || q.text
/** Санал тэнцвэл бүгд ялагч */
const isWinner = (q: Question, result: Result) => result.votes === Math.max(...q.results.map((r) => r.votes))
const winnersOf = (q: Question) => q.results.filter((r) => isWinner(q, r))
/** Байр эзлүүлдэг шагналыг кино хийсэн баг авна. Хариулт нь өөрөө багийн нэр бол давтахгүй. */
const teamOf = (q: Question, { team, text }: Result) => (q.isPodium && team && team !== text ? `${team} баг` : null)
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => clearTimeout(timer))
  })

export function AwardCeremony({ state, sound, camera }: { state: AdminState | null; sound: Sound | null; camera: MediaStream | null }) {
  const [phase, setPhase] = useState<Phase | null>(null)
  const question = state?.screen.mode === 'final' ? state.questions.find((q) => q.id === state.final.questionId) : undefined
  const isRevealed = Boolean(question && state?.final.revealed)
  const isStarted = Boolean(question && state?.final.started)
  const place = question ? state!.final.place : null
  const isMusicOn = Boolean(question && !isRevealed && state?.final.playing)
  const music = state?.music

  useEffect(() => {
    if (music !== undefined) sound?.load(music)
  }, [sound, music])
  useEffect(() => {
    if (!isMusicOn) return
    sound?.suspense()
    return () => sound?.stop()
  }, [sound, isMusicOn])

  // “Ая явуулах” дарсан бол тэр ая давамгайлна
  const isTitleMusicOn = Boolean(question && !isStarted && !isRevealed && !isMusicOn)
  useEffect(() => {
    if (!isTitleMusicOn) return
    sound?.startAwardTitle()
    return () => sound?.stopAwardTitle()
  }, [sound, isTitleMusicOn])

  // Шагналын нэр → (“Эхлэх”) нэр дэвшигчид → (“Ялагчийг гаргах”) ялагч, эсвэл 3, 2, 1-р байр нэг нэгээр
  const stage = place ? `place${place}` : isRevealed ? 'revealed' : isStarted ? 'started' : 'title'
  const key = question ? `${question.id}:${stage}` : ''
  const previousKey = useRef('')
  const latestQuestion = useRef(question)
  useEffect(() => {
    latestQuestion.current = question
  })
  useEffect(() => {
    const q = latestQuestion.current
    // Нэр дэвшигчид дэлгэц дээр байхад ялагч гарвал тэднээс нь тодруулна
    const isLive = Boolean(q) && previousKey.current === `${q!.id}:started` && isRevealed
    const isPlaceLive = Boolean(q) && previousKey.current.startsWith(`${q!.id}:`)
    previousKey.current = key
    if (!q) return
    const controller = new AbortController()
    const { signal } = controller

    async function presentNominees(q: Question) {
      for (const index of q.results.keys()) {
        setPhase({ name: 'nominee', question: q, index, hasPhoto: false })
        await wait(NAME_MS, signal)
        setPhase({ name: 'nominee', question: q, index, hasPhoto: true })
        sound?.applause()
        await wait(PHOTO_MS, signal)
      }
      setPhase({ name: 'board', question: q, isInstant: false, isPicked: false })
    }
    async function revealWinners(q: Question) {
      if (isLive) {
        // Танилцуулга дуусаагүй байхад дарсан бол бүгдийг шууд гаргаад тэндээс нь ялагчийг тодруулна
        setPhase((p) => ({ name: 'board', question: q, isInstant: p?.name === 'board' ? p.isInstant : true, isPicked: true }))
        sound?.reveal()
        await wait(PICK_MS, signal)
      }
      setPhase({ name: 'winner', question: q, isLive })
    }
    if (place) {
      setPhase({ name: 'podium', question: q, place, isLive: isPlaceLive })
      if (isPlaceLive && place === 1) sound?.reveal()
      else if (isPlaceLive) sound?.applause()
    } else if (isRevealed) revealWinners(q)
    else if (isStarted) presentNominees(q)
    else setPhase({ name: 'title', question: q })
    return () => {
      controller.abort()
      sound?.hush()
    }
  }, [key, place, isRevealed, isStarted, sound])

  const className = ['final',
    question && phase?.name === 'nominee' && 'dark',
    question && phase?.name === 'podium' && 'ranked',
    isRevealed && 'crowned',
    isRevealed && phase?.name === 'winner' && winnersOf(phase.question).length === 1 && 'solo'].filter(Boolean).join(' ')
  return (
    <section className={className}>
      <Trophy className="trophy" />
      <Fireworks active={Boolean(question) && phase !== null && (phase.name === 'winner' || (phase.name === 'podium' && phase.place === 1)) && phase.isLive} colors={GOLD} />
      {phase && <PhaseView key={`${phase.name}:${phase.question.id}`} phase={phase} camera={camera} />}
    </section>
  )
}

function Picture({ result, className }: { result: Result; className: string }) {
  return result.image
    ? <img className={className} src={`/images/${result.image}`} alt="" />
    : <span className={`${className} initial`}>{[...result.text][0]}</span>
}

function WinnerPortrait({ result, camera }: { result: Result; camera: MediaStream | null }) {
  if (camera) {
    return (
      <video
        key={camera.id}
        className="whole"
        autoPlay
        muted
        playsInline
        ref={(el) => {
          if (!el) return
          el.srcObject = camera
          void el.play().catch(() => {})
        }}
        onLoadedMetadata={(event) => void event.currentTarget.play().catch(() => {})}
      />
    )
  }
  return <Picture result={result} className="whole" />
}

function PhaseView({ phase, camera }: { phase: Phase; camera: MediaStream | null }) {
  const { question } = phase
  if (phase.name === 'title') {
    return (
      <div className="final-content award-title">
        <p>Номинаци</p>
        <h1>{awardOf(question)}</h1>
      </div>
    )
  }
  if (phase.name === 'nominee') {
    const result = question.results[phase.index]
    return (
      <div key={phase.index} className="final-content namecard">
        <h2>{result.text}</h2>
        {teamOf(question, result) && <p className="film-team">{teamOf(question, result)}</p>}
        <p>{awardOf(question)}</p>
        {phase.hasPhoto && (
          <>
            <div className="photo-layer wipe">
              {result.image && <img className="fill" src={`/images/${result.image}`} alt="" />}
              <Picture result={result} className="whole" />
            </div>
            <div className="wipe-band" />
          </>
        )}
      </div>
    )
  }
  if (phase.name === 'board') return <NomineeBoard {...phase} />
  if (phase.name === 'podium') return <Podium {...phase} />

  const winners = winnersOf(question)
  return (
    <div className={phase.isLive ? 'final-content crowned live' : 'final-content crowned'}>
      <div className={phase.isLive ? 'laureate-layer wipe' : 'laureate-layer'}>
        <ul className="laureates" style={{ '--n': winners.length } as CSSProperties}>
          {winners.map((result) => (
            <li key={result.text}><div className="frame"><WinnerPortrait result={result} camera={camera} /></div><h2>{result.text}</h2></li>
          ))}
        </ul>
        <p className="award-name">{awardOf(question)}</p>
      </div>
      {phase.isLive && <div className="wipe-band" />}
    </div>
  )
}

/** Зарлаагүй байрны тавцан хоосон зогсоно */
function Podium({ question, place: announced, isLive }: Extract<Phase, { name: 'podium' }>) {
  // Дараагийн байр гарахад тавцан дахин шүүрдэж орж ирэхгүй
  const [opening] = useState({ isLive, place: announced })
  const placed = placedResults(question)
  const columns = ([2, 1, 3] as const)
    .map((place) => ({ place, results: placed.filter((r) => r.place === place).map((r) => r.result) }))
    .filter((column) => column.results.length)
  return (
    <div className="final-content podium">
      <div className={opening.isLive ? 'podium-layer wipe' : 'podium-layer'} style={{ '--cols': columns.length } as CSSProperties}>
        <p className="award-name">{awardOf(question)}</p>
        <ol>
          {columns.map(({ place, results }) => (
            <li key={place} className={`place-${place}`} style={{ '--n': results.length } as CSSProperties}>
              {place >= announced && (
                <ul className={opening.isLive && place >= opening.place ? 'after-wipe' : undefined}>
                  {results.map((result) => (
                    <li key={result.id ?? result.text}>
                      <div className="frame"><Picture result={result} className="whole" /></div>
                      <h2>{result.text}</h2>
                      {teamOf(question, result) && <p className="film-team">{teamOf(question, result)}</p>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="plinth"><b>{place}</b>-р байр</p>
            </li>
          ))}
        </ol>
      </div>
      {opening.isLive && <div className="wipe-band" />}
    </div>
  )
}

/** 4-өөс дээш бол хоёр эгнээ: дээр нь цөөн, доор нь олон */
function rowsOf<T>(items: T[]) {
  const n = items.length
  const count = n <= 3 ? 1 : n <= 8 ? 2 : Math.ceil(n / 5)
  const rows: T[][] = []
  for (let r = 0, i = 0; r < count; r++) {
    const size = Math.floor((n - i) / (count - r))
    rows.push(items.slice(i, i + size))
    i += size
  }
  return rows
}

function NomineeBoard({ question, isInstant, isPicked }: Extract<Phase, { name: 'board' }>) {
  const rows = rowsOf(question.results.map((result, index) => ({ result, index })))
  const size = { '--rows': rows.length, '--cols': Math.max(1, ...rows.map((row) => row.length)) } as CSSProperties
  return (
    <div className={isInstant ? 'final-content board instant' : 'final-content board'}>
      <div className="rows" style={size}>
        {rows.map((row, r) => (
          <ul key={r}>
            {row.map(({ result, index }) => (
              <li key={index} style={{ '--i': index } as CSSProperties} className={isPicked ? (isWinner(question, result) ? 'chosen' : 'out') : undefined}>
                <div className="frame"><Picture result={result} className="shot" /></div>
                <p>{result.text}</p>
              </li>
            ))}
          </ul>
        ))}
      </div>
      <aside className="award-mark">
        <Trophy className="mark" />
        <h1>{awardOf(question)}</h1>
      </aside>
    </div>
  )
}
