import { useState } from 'react'
import { api } from '../../lib/api'
import { TextButton, useAdmin } from './actions'
import { SaveForm } from './SaveForm'

type Round = { name: string; scores: string[] }
type Draft = { names: string[]; rounds: Round[]; agents: string[] }
const MAX_ROUNDS = 10

/** Утсаар оруулахад: нэг дэлгэцэнд нэг үеийн оноо. Нэр, үеийн тохиргоо доор нь хураагдсан. */
export function ScoresTab() {
  const { state: { scores: { teams, rounds, editableRounds }, agents } } = useAdmin()
  const [edited, setDraft] = useState<Draft | null>(null) // бичиж байх үед шинэчлэлт арчихгүй
  const [selected, setSelected] = useState<number | 'agents'>(0)
  const draft = edited ?? {
    names: teams.map((t) => t.name),
    agents: teams.map((t) => String(t.agentPoints)),
    rounds: rounds.slice(0, editableRounds).map((name, r) => ({ name, scores: teams.map((t) => String(t.scores[r])) })),
  }
  const isAgents = selected === 'agents'
  const current = isAgents ? -1 : Math.min(selected, draft.rounds.length - 1)
  const scores = isAgents ? draft.agents : draft.rounds[current].scores
  const roundName = isAgents ? 'Нууц агент' : draft.rounds[current].name
  const setRound = (index: number, change: Partial<Round>) =>
    setDraft({ ...draft, rounds: draft.rounds.map((r, i) => (i === index ? { ...r, ...change } : r)) })
  function setScore(team: number, value: string) {
    const changed = scores.map((s, i) => (i === team ? value : s))
    if (isAgents) setDraft({ ...draft, agents: changed })
    else setRound(current, { scores: changed })
  }
  const agentsAt = (team: number) => agents.list.filter((a) => a.table === team + 1).map((a) => a.name).join(', ')
  const totalOf = (team: number) => draft.rounds.reduce((sum, r) => sum + Number(r.scores[team]), Number(draft.agents[team]))
  const labelOf = (team: number) => draft.names[team] || `${team + 1}-р ширээ`

  function addRound() {
    setDraft({ ...draft, rounds: [...draft.rounds, { name: `${draft.rounds.length + 1}-р үе`, scores: draft.names.map(() => '0') }] })
    setSelected(draft.rounds.length)
  }
  function removeRound(index: number) {
    const { name, scores } = draft.rounds[index]
    if (scores.some(Number) && !confirm(`“${name}” үеийг бүх оноотой нь хасах уу?`)) return
    setDraft({ ...draft, rounds: draft.rounds.filter((_, i) => i !== index) })
  }

  return (
    <SaveForm className="panel editor score-form" onSaved={() => setDraft(null)} onSave={() => api('PUT', '/admin/scores', {
      names: draft.names,
      agents: draft.agents.map(Number),
      rounds: draft.rounds.map(({ name, scores }) => ({ name, scores: scores.map(Number) })),
    })}>
      <h2>Багуудын оноо</h2>
      <div className="score-rounds">
        {draft.rounds.map(({ name }, r) => (
          <button key={r} type="button" aria-pressed={r === current} onClick={() => setSelected(r)}>{name || `${r + 1}-р үе`}</button>
        ))}
        <button type="button" aria-pressed={isAgents} onClick={() => setSelected('agents')}>Нууц агент</button>
      </div>
      <ul className="score-rows">
        {draft.names.map((_, t) => {
          const step = (by: number) => setScore(t, String(Number(scores[t]) + by))
          return (
            <li key={t}>
              <div><b>{labelOf(t)}</b>{isAgents && <span>{agentsAt(t) || 'Агент сонгоогүй'}</span>}<span className="muted">Нийт {totalOf(t).toLocaleString('en-US')}</span></div>
              <div className="score-stepper">
                <button type="button" aria-label={`${labelOf(t)}: 1 оноо хасах`} onClick={() => step(-1)}>−</button>
                <input type="number" inputMode="numeric" step="1" min="-99999" max="99999" value={scores[t]} aria-label={`${labelOf(t)}, ${roundName}`}
                  onFocus={(e) => e.target.select()} onChange={(e) => setScore(t, e.target.value)} />
                <button type="button" aria-label={`${labelOf(t)}: 1 оноо нэмэх`} onClick={() => step(1)}>+</button>
              </div>
            </li>
          )
        })}
      </ul>
      <details className="score-setup">
        <summary>Багийн нэр засах, үе нэмэх</summary>
        <div>
          <fieldset>
            <legend>Багийн нэр</legend>
            {draft.names.map((name, t) => (
              <input key={t} value={name} maxLength={40} placeholder={`${t + 1}-р ширээ`} aria-label={`${t + 1}-р ширээний багийн нэр`}
                onChange={(e) => setDraft({ ...draft, names: draft.names.map((n, i) => (i === t ? e.target.value : n)) })} />
            ))}
          </fieldset>
          <fieldset>
            <legend>Үеийн нэр</legend>
            {draft.rounds.map(({ name }, r) => (
              <div key={r} className="score-round">
                <input value={name} maxLength={30} aria-label={`${r + 1}-р үеийн нэр`} onChange={(e) => setRound(r, { name: e.target.value })} />
                <TextButton className="danger" disabled={draft.rounds.length === 1} onClick={() => removeRound(r)}>Хасах</TextButton>
              </div>
            ))}
            <TextButton disabled={draft.rounds.length >= MAX_ROUNDS} onClick={addRound}>Үе нэмэх</TextButton>
          </fieldset>
        </div>
      </details>
      {edited && <p className="score-unsaved">Хадгалаагүй өөрчлөлт байна.</p>}
    </SaveForm>
  )
}
