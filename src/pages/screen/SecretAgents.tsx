import { type CSSProperties, useEffect, useState } from 'react'
import logoUrl from '../../assets/agents/007.svg'
import { teamName } from '../../lib/scores'
import type { Sound } from '../../lib/sound'
import type { AdminState, Agent, TeamScore } from '../../lib/types'

const QUESTION = 'Багийн нууц агент хэн байсан бэ?'
const COUNT_DELAY_MS = 1500 // гол нээгдэж, нэр гарсны дараа оноо тоологдоно
const COUNT_MS = 1600
const HOLE = 210
const BLADES = 8

const teamOf = (agent: Agent, teams: TeamScore[]) => teams.find((t) => t.table === agent.table)

/** Нууц агент: асуулт → агент бүр бууны голын нүхэнд илчлэгдэнэ → бүгд хамт */
export function SecretAgents({ state, sound }: { state: AdminState | null; sound: Sound | null }) {
  const isOn = state?.screen.mode === 'hero'
  const { list = [], step = 0 } = state?.agents ?? {}
  const teams = state?.scores.teams ?? []
  const agent = list[step - 1]
  const isBoard = step > list.length
  const music = state?.agentMusic

  useEffect(() => {
    if (music !== undefined) sound?.loadTheme(music)
    if (!isOn || !music) return
    sound?.startTheme()
    return () => sound?.stopTheme()
  }, [sound, music, isOn])

  const images = list.map((a) => a.image).filter(Boolean).join()
  useEffect(() => {
    if (isOn && images) for (const image of images.split(',')) new Image().src = `/images/${image}`
  }, [isOn, images])

  return (
    <section className="agents">
      {isOn && (isBoard ? <AgentBoard agents={list} teams={teams} /> : (
        <>
          <Barrel turn={step} />
          <div key={`hole:${step}`} className="barrel-hole"><Portrait agent={agent} /></div>
          {agent ? <Dossier key={`text:${step}`} agent={agent} number={step} team={teamOf(agent, teams)} /> : (
            <div className="agent-text agent-question">
              <img src={logoUrl} alt="007" />
              <h1>{QUESTION}</h1>
            </div>
          )}
          {!agent && <i className="barrel-dot" />}
        </>
      ))}
    </section>
  )
}

function Dossier({ agent, number, team }: { agent: Agent; number: number; team?: TeamScore }) {
  return (
    <div className="agent-text">
      <p>Агент {codeOf(number)}</p>
      <h1>{agent.name}</h1>
      {team && (
        <>
          <h2>{teamName(team)}{team.name && `, ${team.table}-р ширээ`}</h2>
          {/* Багийн нийт оноог энд гаргахгүй: дараагийн “Багийн оноо” дэлгэцийн ялагч урьдчилан мэдэгдэнэ */}
          <div className="agent-points"><b>{team.agentPoints > 0 && '+'}<CountUp to={team.agentPoints} /></b> <span>оноо багтаа авчирсан</span></div>
        </>
      )}
    </div>
  )
}

function AgentBoard({ agents, teams }: { agents: Agent[]; teams: TeamScore[] }) {
  const ranked = agents.map((agent, i) => ({ agent, number: i + 1, team: teamOf(agent, teams) }))
    .sort((a, b) => (b.team?.agentPoints ?? -Infinity) - (a.team?.agentPoints ?? -Infinity) || a.number - b.number)
  const rows = ranked.length <= 5 ? 1 : 2
  const size = { '--rows': rows, '--cols': Math.ceil(ranked.length / rows) } as CSSProperties
  return (
    <div className="agent-board" style={size}>
      <header><img src={logoUrl} alt="007" /><h1>Нууц агентууд</h1></header>
      <ul>
        {ranked.map(({ agent, number, team }, i) => (
          <li key={agent.id} style={{ '--i': i } as CSSProperties}>
            <div className="agent-face"><Portrait agent={agent} /></div>
            <p>{codeOf(number)}</p>
            <h2>{agent.name}</h2>
            {team && <p>{teamName(team)}</p>}
            {team && <b>{signed(team.agentPoints)} оноо</b>}
          </li>
        ))}
      </ul>
    </div>
  )
}

const signed = (points: number) => (points > 0 ? `+${points}` : String(points))
const codeOf = (number: number) => String(number).padStart(3, '0')

function Portrait({ agent }: { agent?: Agent }) {
  return agent?.image ? <img src={`/images/${agent.image}`} alt="" /> : <Silhouette />
}

function CountUp({ to }: { to: number }) {
  const [value, setValue] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? to : 0))
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setValue(to)
    const start = performance.now() + COUNT_DELAY_MS
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / COUNT_MS))
      setValue(Math.round(to * (1 - (1 - progress) ** 3)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [to])
  return value.toLocaleString('en-US')
}

/** Бууны голын мушгиа ховил, нүхнээс гадагш эргэлдэнэ */
const RIFLING = Array.from({ length: BLADES }, (_, i) => {
  const edge = (offset: number) => Array.from({ length: 25 }, (_, k) => {
    const radius = HOLE * 7 ** (k / 24)
    const angle = ((i + offset) / BLADES) * 2 * Math.PI + Math.log(radius / HOLE) * 0.75
    return `${(radius * Math.cos(angle)).toFixed(1)} ${(radius * Math.sin(angle)).toFixed(1)}`
  })
  return `M${edge(0).join('L')}L${edge(0.55).reverse().join('L')}Z`
})

function Barrel({ turn }: { turn: number }) {
  return (
    <svg className="barrel" viewBox="-1000 -1000 2000 2000" style={{ '--turn': `${turn * -45}deg` } as CSSProperties} aria-hidden="true">
      <defs>
        <radialGradient id="barrel-land" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1000">
          <stop offset=".21" stopColor="#d9dde2" /><stop offset=".3" stopColor="#7d838c" /><stop offset=".55" stopColor="#30343b" /><stop offset="1" stopColor="#0c0d10" />
        </radialGradient>
        <radialGradient id="barrel-groove" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1000">
          <stop offset=".21" stopColor="#4b5058" /><stop offset=".4" stopColor="#16181c" /><stop offset="1" stopColor="#030304" />
        </radialGradient>
      </defs>
      <circle r="1450" fill="url(#barrel-groove)" />
      {RIFLING.map((d) => <path key={d} d={d} fill="url(#barrel-land)" />)}
      <circle r={HOLE + 5} fill="none" stroke="#050506" strokeWidth="14" />
    </svg>
  )
}

function Silhouette() {
  return (
    <svg viewBox="0 0 400 400" aria-hidden="true">
      <rect width="400" height="400" fill="#eef0f2" />
      <path fill="#0a0a0c" d="M200 62c-40 0-63 29-61 72 1 34 13 61 31 76v28c-9 13-29 20-54 28-47 15-72 45-78 134h324c-6-89-31-119-78-134-25-8-45-15-54-28v-28c18-15 30-42 31-76 2-43-21-72-61-72Z" />
      <path fill="#eef0f2" d="m168 252 32 118 32-118-32 14Z" />
      <path fill="#0a0a0c" d="m200 268-29-15v31Zm0 0 29-15v31Z" />
      <circle cx="200" cy="308" r="3.5" fill="#0a0a0c" /><circle cx="200" cy="332" r="3.5" fill="#0a0a0c" />
    </svg>
  )
}
