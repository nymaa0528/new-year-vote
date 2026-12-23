import { type CSSProperties, useEffect, useState } from 'react'
import { Fireworks } from '../../components/Fireworks'
import { useIdle } from '../../lib/hooks'
import { rankTeams, teamName } from '../../lib/scores'
import type { Sound } from '../../lib/sound'
import type { Scores, TeamScore } from '../../lib/types'

const STAGGER_MS = 260 // тухайн үед бага оноо авсан багийнх эхэлж бууна
const LAND_MS = 600
const CROWN_PAUSE_MS = 1300
const TOWER_VH = 40
const LID_VH = 1.7
const SNOW_VH = 6 // оноогүй багийн тоо цасан дээр биш, тэнгэрт гарна
// Үе бүрийн бэлгийн цаас, тууз, тооны өнгө
const PAPERS = [
  ['#c4213b', '#ffd35c', '#fff'], ['#1f7a4d', '#f2f7fb', '#fff'], ['#f7b733', '#a91d32', '#10263a'],
  ['#2f8fc4', '#ffd35c', '#fff'], ['#f2f7fb', '#c4213b', '#10263a'],
]

type Props = { scores?: Scores; isOn: boolean; sound: Sound | null; onStep?: (step: number) => void }

/** Үе бүрийн оноо бэлэг болж багийн цамхаг дээр бууна. Сүүлийн үеийн дараа ялагчийн орой дээр од гарна. */
export function ScoreBoard({ scores, isOn, sound, onStep }: Props) {
  return (
    <section className="scores">
      {isOn && scores && <Towers scores={scores} sound={sound} />}
      {isOn && scores && onStep && <StepControls scores={scores} onStep={onStep} />}
    </section>
  )
}

function Towers({ scores: { rounds, teams, step }, sound }: { scores: Scores; sound: Sound | null }) {
  const round = step - 1
  const order = [...teams].sort((a, b) => (a.scores[round] ?? 0) - (b.scores[round] ?? 0))
  const delayOf = (team: TeamScore) => order.indexOf(team) * STAGGER_MS
  const heights = teams.flatMap((t) => rounds.map((_, r) => heightOf(giftsOf(t.scores, r + 1))))
  const unit = TOWER_VH / Math.max(1, ...heights)

  const isLast = step === rounds.length
  const hasWinner = teams.some((t) => t.total !== teams[0].total)
  const isCrowned = useCrown(isLast && hasWinner, teams.length * STAGGER_MS + LAND_MS + CROWN_PAUSE_MS)
  const ranked = rankTeams(teams)
  const winners = ranked.filter((r) => r.rank === 1).map((r) => teamName(r.team))

  useEffect(() => {
    if (isCrowned) sound?.reveal()
    else if (step > 0 && !isLast) sound?.applause()
  }, [sound, step, isLast, isCrowned])

  const title = !step ? 'Багуудын оноо' : isCrowned ? `Ялагч: ${winners.join(', ')}` : rounds[round]
  return (
    <>
      <Fireworks active={isCrowned} />
      <h1 key={title} className={step ? undefined : 'opening'}>{title}</h1>
      <div className="score-snow" />
      <ul className={isCrowned ? 'towers crowned' : 'towers'} style={{ '--n': teams.length } as CSSProperties}>
        {teams.map((team) => (
          <Tower key={team.table} team={team} step={step} unit={unit} delay={delayOf(team)}
            place={isLast && hasWinner && isCrowned ? ranked.find((r) => r.team === team)!.rank : undefined} />
        ))}
      </ul>
    </>
  )
}

function Tower({ team, step, unit, delay, place }: { team: TeamScore; step: number; unit: number; delay: number; place?: number }) {
  const gifts = giftsOf(team.scores, step)
  const total = useDelayed(step ? team.scores.slice(0, step).reduce((sum, n) => sum + n, 0) : null, delay + LAND_MS)
  const style = { '--delay': `${delay}ms`, '--height': `${Math.max(SNOW_VH, heightOf(gifts) * unit)}vh` } as CSSProperties
  return (
    <li className={place === 1 ? 'tower first' : 'tower'} style={style}>
      <div className="tower-stack">
        {gifts.map(({ round, points }) => {
          const [paper, ribbon, ink] = PAPERS[round % PAPERS.length]
          const height = points * unit
          const lid = Math.min(LID_VH, height * 0.34)
          return (
            <div key={round} className={round === step - 1 ? 'gift falling' : 'gift'}
              style={{ height: `${height}vh`, '--paper': paper, '--ribbon': ribbon, '--lid': `${lid}vh`, color: ink, fontSize: `${Math.min(4.4, (height - lid) * 0.85)}vh` } as CSSProperties}>
              {height > 3.5 && points}
            </div>
          )
        })}
      </div>
      <div className="tower-top">
        {place === 1 && <Star />}
        {total !== null && <b>{total.toLocaleString('en-US')}</b>}
      </div>
      <div className="tower-name">
        <h2>{teamName(team)}</h2>
        <p>{place ? `${place}-р байр` : team.name && `${team.table}-р ширээ`}</p>
      </div>
    </li>
  )
}

function StepControls({ scores: { rounds, step }, onStep }: { scores: Scores; onStep: (step: number) => void }) {
  const isIdle = useIdle()
  return (
    <div className="stage-controls" data-idle={isIdle || undefined}>
      <button type="button" disabled={!step} onClick={() => onStep(step - 1)}>Буцах</button>
      <button type="button" disabled={step === rounds.length} onClick={() => onStep(step + 1)}>{rounds[step] ?? 'Бүх үе гарсан'}</button>
    </div>
  )
}

function Star() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path fill="#ffd35c" d="m50 3 14 31 34 4-25 23 7 34-30-17-30 17 7-34L2 38l34-4Z" />
      <path fill="#f0a91f" d="M50 3v75L20 95l7-34L2 38l34-4Z" opacity=".55" />
    </svg>
  )
}

type Gift = { round: number; points: number }
const heightOf = (gifts: Gift[]) => gifts.reduce((sum, g) => sum + g.points, 0)

/** Хасах оноо дээд талын бэлгээс хасагдах тул цамхгийн өндөр нийт оноотой үргэлж тэнцэнэ */
function giftsOf(scores: number[], count: number) {
  const gifts: Gift[] = []
  let debt = 0
  for (const [round, score] of scores.slice(0, count).entries()) {
    if (score > 0) gifts.push({ round, points: score })
    else debt -= score
    while (debt > 0 && gifts.length) {
      const top = gifts.at(-1)!
      const cut = Math.min(debt, top.points)
      top.points -= cut
      debt -= cut
      if (!top.points) gifts.pop()
    }
  }
  return gifts
}

function useDelayed<T>(value: T, ms: number) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setShown(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return shown
}

function useCrown(isDue: boolean, ms: number) {
  const [isCrowned, setIsCrowned] = useState(false)
  useEffect(() => {
    if (!isDue) return
    const timer = setTimeout(() => setIsCrowned(true), ms)
    return () => {
      clearTimeout(timer)
      setIsCrowned(false)
    }
  }, [isDue, ms])
  return isCrowned
}
