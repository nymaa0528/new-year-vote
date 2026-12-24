import { useState } from 'react'
import { api } from '../../lib/api'
import type { Member } from '../../lib/types'
import { DeleteButton, TextButton, useAdmin } from './actions'
import { SaveForm } from './SaveForm'
import { SharePanel } from './SharePanel'
import { parseMembers, squash } from './teams'

export function LotteryTab() {
  const { state: { lottery: { members, qr, url } } } = useAdmin()
  return (
    <div className="stack">
      <SharePanel title="Сугалааны дугаар авсан" count={members.filter((m) => m.number).length} total={members.length} qr={qr} url={url} alt="Сугалааны дугаар авах хуудасны QR код" fileName="sugalaa-qr.png">
        <a href="/lottery-screen" target="_blank">Сугалааны дэлгэцийг нээх</a>
      </SharePanel>
      <Tables />
      <Winners />
      <People />
      <CardTexts />
    </div>
  )
}

const tableOf = (m: Member) => m.table ?? m.assignedTable
const byNumber = (a: Member, b: Member) => (a.number ?? Infinity) - (b.number ?? Infinity)

function Tables() {
  const { state: { lottery: { members, tables } } } = useAdmin()
  const taken = members.filter((m) => m.number).length
  const undecided = members.filter((m) => !tableOf(m))
  if (!members.length) return null
  return (
    <section className="panel stack">
      <h2>Ширээ, дугаар</h2>
      <p className="muted">Буруу нэр сонгосон бол дугаарыг нь цуцална. Тэр хүн дахин авч болно.</p>
      <div className="table-grid">
        {Array.from({ length: tables }, (_, i) => {
          const seated = members.filter((m) => tableOf(m) === i + 1).sort(byNumber)
          return (
            <section key={i} className="table-card">
              <h3>{i + 1}-р ширээ <small>{seated.filter((m) => m.number).length}/{seated.length} авсан</small></h3>
              <ul>
                {seated.map((m) => (
                  <li key={m.id} className={m.number ? undefined : 'waiting'}>
                    <b>{m.number ?? '–'}</b>
                    <span>{m.name}{m.isAgent && <em>Агент</em>}</span>
                    {m.number && <DeleteButton path={`/admin/lottery/tickets/${m.id}`} confirmText={`${m.name}-ийн ${m.number} дугаарыг цуцлах уу?`}>Цуцлах</DeleteButton>}
                  </li>
                ))}
                {!seated.length && <li className="waiting">Хүн алга</li>}
              </ul>
            </section>
          )
        })}
      </div>
      {undecided.length > 0 && <p className="muted">Дугаар авахдаа ширээгээ сонгох {undecided.length} хүн: {undecided.map((m) => m.name).join(', ')}</p>}
      {taken > 0 && <div><DeleteButton path="/admin/lottery/tickets" confirmText="Бүх хүний сугалааны дугаар болон тодорсон азтнуудыг устгах уу? Хүн бүр дахин дугаар авах шаардлагатай болно.">Бүх сугалааг устгах</DeleteButton></div>}
    </section>
  )
}

function Winners() {
  const { state: { draw: { winners } } } = useAdmin()
  return (
    <section className="panel stack">
      <h2>Тодорсон азтан{winners.length > 0 && `: ${winners.length}`}</h2>
      {!winners.length && <p className="muted">Одоогоор алга. “Удирдах” хэсгийн “Азтан” дээр хүрд эргүүлж тодруулна.</p>}
      <ul className="people">
        {winners.map((w) => (
          <li key={w.id}>
            <b className="number">{w.number}</b>
            <span>{w.name}<small>{w.table}-р ширээ</small></span>
            <DeleteButton path={`/admin/draws/${w.id}`} confirmText={`${w.name}-г азтны жагсаалтаас хасах уу? Дахин хүрдэн дээр гарна.`} />
          </li>
        ))}
      </ul>
      {winners.length > 0 && <div><DeleteButton path="/admin/draws" confirmText="Бүх азтныг арилгах уу? Бүгд дахин хүрдэн дээр гарна.">Бүх азтныг арилгах</DeleteButton></div>}
    </section>
  )
}

type Person = { name: string; table: number | null }

/** Хүн, ширээний жагсаалт. Дугаар авсан хүний ширээг солихгүй, агент болон дугаартай хүнийг хасахгүй. */
function People() {
  const { state: { lottery } } = useAdmin()
  const [draft, setDraft] = useState<{ tables: string; people: Person[] } | null>(null) // засаж байх үед шинэчлэлт арчихгүй
  const [adding, setAdding] = useState('')
  const { tables, people } = draft ?? {
    tables: String(lottery.tables),
    people: lottery.members.map((m) => ({ name: m.name, table: m.assignedTable })),
  }
  const saved = new Map(lottery.members.map((m) => [m.name, m]))
  const setTable = (name: string, table: number | null) => setDraft({ tables, people: people.map((p) => (p.name === name ? { name, table } : p)) })

  function add() {
    const known = new Set(people.map((p) => squash(p.name)))
    const added = parseMembers(adding).filter((p) => !known.has(squash(p.name)) && known.add(squash(p.name)))
    setDraft({ tables, people: [...added, ...people] })
    setAdding('')
  }
  return (
    <SaveForm className="panel editor" isDirty={draft !== null} onSaved={() => setDraft(null)} onSave={() => api('PUT', '/admin/lottery', {
      tables: Number(tables), members: people, agentText: lottery.agentText, greeting: lottery.greeting,
    })}>
      <h2>Хүмүүсийн жагсаалт: {people.length}</h2>
      <label className="table-count">Ширээний тоо <input type="number" min="1" max="100" inputMode="numeric" value={tables} onChange={(e) => setDraft({ tables: e.target.value, people })} /></label>
      <label>Хүн нэмэх <textarea rows={2} placeholder={'Б.Болд\nД.Сараа, 3'} value={adding} onChange={(e) => setAdding(e.target.value)} />
        <span className="muted">Мөр бүрт нэг хүн. Ард нь таслал тавиад ширээг нь бичиж болно.</span></label>
      <div><TextButton disabled={!adding.trim()} onClick={add}>Жагсаалтад нэмэх</TextButton></div>
      <ul className="people">
        {people.map(({ name, table }) => {
          const member = saved.get(name)
          const isFixed = Boolean(member?.number)
          return (
            <li key={name}>
              <span>{name}{isFixed && <small>{member!.number} дугаартай</small>}{member?.isAgent && <small>Нууц агент</small>}</span>
              <select aria-label={`${name}: ширээ`} disabled={isFixed} value={(isFixed ? member!.table : table) ?? ''} onChange={(e) => setTable(name, Number(e.target.value) || null)}>
                <option value="">Өөрөө сонгоно</option>
                {Array.from({ length: Math.max(Number(tables) || 0, table ?? 0) }, (_, i) => <option key={i} value={i + 1}>{i + 1}-р ширээ</option>)}
              </select>
              <TextButton className="danger" disabled={isFixed || member?.isAgent} onClick={() => setDraft({ tables, people: people.filter((p) => p.name !== name) })}>Хасах</TextButton>
            </li>
          )
        })}
      </ul>
    </SaveForm>
  )
}

function CardTexts() {
  const { state: { lottery } } = useAdmin()
  const [draft, setDraft] = useState<{ agentText: string; greeting: string } | null>(null)
  const values = draft ?? { agentText: lottery.agentText, greeting: lottery.greeting }
  return (
    <SaveForm className="panel editor" isDirty={draft !== null} onSaved={() => setDraft(null)} onSave={() => api('PUT', '/admin/lottery', {
      ...values, tables: lottery.tables, members: lottery.members.map((m) => ({ name: m.name, table: m.assignedTable })),
    })}>
      <h2>Картын ард гарах үг</h2>
      <label>Нууц агентад <textarea rows={2} maxLength={300} value={values.agentText} onChange={(e) => setDraft({ ...values, agentText: e.target.value })} /></label>
      <label>Бусад хүмүүст <textarea rows={2} maxLength={300} value={values.greeting} onChange={(e) => setDraft({ ...values, greeting: e.target.value })} /></label>
    </SaveForm>
  )
}
