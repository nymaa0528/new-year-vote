import { useState } from 'react'
import { api } from '../../lib/api'
import { DeleteButton, TextButton, useAdmin } from './actions'
import { SaveForm } from './SaveForm'
import { SharePanel } from './SharePanel'
import { teamNamesOf } from './teams'

export function GuestsTab() {
  const { state: { url, qr, voters, lottery: { members } } } = useAdmin()
  return (
    <div className="stack">
      <SharePanel title="Санал өгөхөөр бүртгүүлсэн" count={voters.length} total={members.length} qr={qr} url={url} alt="Санал өгөх хуудасны QR код" fileName="sanal-huraalt-qr.png" />
      <Voters />
      <Teams />
    </div>
  )
}

function Voters() {
  const { state: { voters, questions, lottery: { members } } } = useAdmin()
  const [query, setQuery] = useState('')
  const joined = new Set(voters.map((v) => v.name))
  const missing = members.filter((m) => !joined.has(m.name))
  const shown = voters.filter((v) => v.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <section className="panel stack">
      <h2>Бүртгүүлсэн хүмүүс</h2>
      {voters.length > 8 && <input type="search" placeholder="Нэрээр хайх" aria-label="Бүртгүүлсэн хүн хайх" value={query} onChange={(e) => setQuery(e.target.value)} />}
      {!voters.length && <p className="muted">Одоогоор хэн ч бүртгүүлээгүй байна. QR кодыг уншуулна уу.</p>}
      <ul className="people">
        {shown.map((v) => (
          <li key={v.id}>
            <span>{v.name}<small>{questions.length ? `${v.answered}/${questions.length} асуултад санал өгсөн` : 'Бүртгүүлсэн'}</small></span>
            <DeleteButton path={`/admin/voters/${v.id}`} confirmText={`${v.name}-г хасаж, ${v.answered} саналыг нь устгах уу? Дараа нь дахин бүртгүүлж болно.`} />
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <details className="more">
          <summary>Бүртгүүлээгүй {missing.length} хүн</summary>
          <p>{missing.map((m) => m.name).join(', ')}</p>
        </details>
      )}
    </section>
  )
}

type Team = { key: number; name: string; members: string[] }
let teamKey = 0

/** Баг бүр нэг карт: хүнийг жагсаалтаас нэмж, нэр дээр нь дарж хасна */
function Teams() {
  const { state: { lottery: { members } } } = useAdmin()
  const [draft, setDraft] = useState<Team[] | null>(null) // засаж байх үед шинэчлэлт арчихгүй
  const teams = draft ?? teamNamesOf(members).map((name, i) => ({ key: -1 - i, name, members: members.filter((m) => m.team === name).map((m) => m.name) }))
  const update = (key: number, change: Partial<Team>) => setDraft(teams.map((t) => (t.key === key ? { ...t, ...change } : t)))
  const assigned = new Set(teams.flatMap((t) => t.members))
  const free = members.filter((m) => !assigned.has(m.name))
  return (
    <SaveForm className="panel editor" isDirty={draft !== null} onSaved={() => setDraft(null)}
      onSave={() => api('PUT', '/admin/teams', { teams: teams.filter((t) => t.members.length).map(({ name, members }) => ({ name, members })) })}>
      <h2>Санал хураалтын баг</h2>
      <p className="muted">Хүн өөрийн багийн хүнд санал өгөхгүй. Багт ороогүй хүн хэнд ч санал өгнө. Ширээний хуваариас тусдаа.</p>
      <div className="team-grid">
        {teams.map((team) => (
          <section key={team.key} className="team">
            <div className="team-head">
              <input value={team.name} maxLength={40} required placeholder="Багийн нэр" aria-label="Багийн нэр" onChange={(e) => update(team.key, { name: e.target.value })} />
              <TextButton className="danger" onClick={() => setDraft(teams.filter((t) => t.key !== team.key))}>Баг хасах</TextButton>
            </div>
            <ul className="chips">
              {team.members.map((name) => (
                <li key={name}>
                  <button type="button" aria-label={`${name}-г багаас хасах`} onClick={() => update(team.key, { members: team.members.filter((m) => m !== name) })}>{name}<span aria-hidden="true">×</span></button>
                </li>
              ))}
            </ul>
            <select value="" aria-label={`${team.name || 'Шинэ баг'}: хүн нэмэх`} disabled={!free.length} onChange={(e) => update(team.key, { members: [...team.members, e.target.value] })}>
              <option value="" disabled>{free.length ? 'Хүн нэмэх' : 'Багт ороогүй хүн алга'}</option>
              {free.map((m) => <option key={m.id}>{m.name}</option>)}
            </select>
          </section>
        ))}
      </div>
      <div><TextButton onClick={() => setDraft([...teams, { key: ++teamKey, name: '', members: [] }])}>Баг нэмэх</TextButton></div>
      {free.length > 0 && <p className="muted">Багт ороогүй {free.length} хүн: {free.map((m) => m.name).join(', ')}</p>}
    </SaveForm>
  )
}
