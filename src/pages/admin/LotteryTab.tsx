import { useState } from 'react'
import { QrLink } from '../../components/QrLink'
import { api } from '../../lib/api'
import { DeleteButton, useAdmin } from './actions'
import { SaveForm } from './SaveForm'
import { formatMembers, parseMembers } from './teams'

export function LotteryTab() {
  return <div className="stack"><Tickets /><Winners /><LotterySettings /></div>
}

function Tickets() {
  const { state: { lottery: { members, tables, qr, url } } } = useAdmin()
  const taken = members.filter((m) => m.number).sort((a, b) => a.number! - b.number!)
  return (
    <section className="panel guests">
      <div className="side">
        <QrLink qr={qr} url={url} alt="Сугалааны дугаар авах хуудасны QR код" fileName="sugalaa-qr.png" />
        <a href="/lottery-screen" target="_blank">Сугалааны дэлгэцийг нээх</a>
        <p className="muted">Тайзны дэлгэцээс тусдаа. Хоёр дэлгэц зэрэг ажиллана.</p>
      </div>
      <div className="stack">
        <h2>{members.length ? `Дугаар авсан: ${taken.length}/${members.length}` : 'Нэрс оруулаагүй байна. Доорх тохиргоонд нэрсээ оруулж хадгална уу.'}</h2>
        <ul className="table-summary">
          {Array.from({ length: tables }, (_, i) => {
            const seated = taken.filter((m) => m.table === i + 1)
            const agents = members.filter((m) => m.isAgent && (m.table ?? m.assignedTable) === i + 1)
            return (
              <li key={i}><b>{i + 1}-р ширээ</b> {seated.length} хүн. <span className="muted">{agents.length ? `Нууц агент: ${agents.map((m) => m.name).join(', ')}` : 'Нууц агент сонгоогүй'}</span></li>
            )
          })}
        </ul>
        <p className="muted">Буруу нэр сонгосон хүний дугаарыг цуцалбал тэр хүн дахин авах боломжтой болно.</p>
        <ul>
          {taken.map((m) => (
            <li key={m.id} className="voter">
              <span><b>{m.number}</b> {m.name}, {m.table}-р ширээ{m.isAgent && <span className="award"> Нууц агент</span>}</span>
              <DeleteButton path={`/admin/lottery/tickets/${m.id}`} confirmText={`${m.name}-ийн ${m.number} дугаарыг цуцлах уу?`}>Цуцлах</DeleteButton>
            </li>
          ))}
        </ul>
        {taken.length > 0 && (
          <div><DeleteButton path="/admin/lottery/tickets" confirmText="Бүх хүний сугалааны дугаар болон тодорсон азтнуудыг устгах уу? Хүн бүр дахин дугаар авах шаардлагатай болно.">Бүх сугалааг устгах</DeleteButton></div>
        )}
      </div>
    </section>
  )
}

function Winners() {
  const { state: { draw: { winners } } } = useAdmin()
  return (
    <section className="panel stack">
      <h2>Тодорсон азтан</h2>
      <p className="muted">Азтан тайзан дээр “Азтан” горимд хүрдээр тодорно. Ирээгүй азтныг хасвал дахин хүрдэн дээр гарна.</p>
      <ul>
        {!winners.length && <li className="muted">Одоогоор азтан тодроогүй.</li>}
        {winners.map((w, i) => (
          <li key={w.id} className="voter">
            <span>{i + 1}. <b>{w.number}</b> {w.name}, {w.table}-р ширээ</span>
            <DeleteButton path={`/admin/draws/${w.id}`} confirmText={`${w.name}-г азтны жагсаалтаас хасах уу?`} />
          </li>
        ))}
      </ul>
      {winners.length > 0 && (
        <div><DeleteButton path="/admin/draws" confirmText="Бүх азтныг арилгах уу? Бүгд дахин хүрдэн дээр гарна.">Бүх азтныг арилгах</DeleteButton></div>
      )}
    </section>
  )
}

type Draft = { tables: string; names: string; agentText: string; greeting: string }

function LotterySettings() {
  const { state: { lottery } } = useAdmin()
  const [draft, setDraft] = useState<Draft | null>(null) // бичиж байх үед шинэчлэлт арчихгүй
  const values = draft ?? {
    tables: String(lottery.tables),
    names: formatMembers(lottery.members),
    agentText: lottery.agentText,
    greeting: lottery.greeting,
  }
  const field = (name: keyof Draft) => ({
    name,
    value: values[name],
    onChange: (e: { target: { value: string } }) => setDraft({ ...values, [name]: e.target.value }),
  })
  const people = parseMembers(values.names)
  const freeCount = people.filter((m) => !m.table).length
  return (
    <SaveForm className="panel editor" onSaved={() => setDraft(null)}
      onSave={() => api('PUT', '/admin/lottery', { ...values, tables: Number(values.tables), members: people, names: undefined })}>
      <h2>Сугалааны тохиргоо</h2>
      <label>Ширээний тоо <input type="number" min="1" max="100" inputMode="numeric" {...field('tables')} /></label>
      <label>Хүмүүс, ширээ <textarea rows={10} placeholder="Б.Болд, 1" {...field('names')} />
        <span className="muted">Мөр бүрт нэг хүн: “Нэр, ширээ”. Ширээгүй бичвэл хүн өөрөө сонгоно. Одоо {people.length} хүн{freeCount ? `, үүнээс ${freeCount} нь ширээгүй.` : '.'}</span></label>
      <label>Нууц агентын тайлбар <textarea rows={2} maxLength={300} {...field('agentText')} />
        <span className="muted">Нууц агентын картын ард “НУУЦ АГЕНТ” гэсэн үгийн доор гарна. Агентуудаа “Агент” хэсэгт сонгоно.</span></label>
      <label>Мэндчилгээ <textarea rows={2} maxLength={300} {...field('greeting')} />
        <span className="muted">Бусад хүмүүсийн картын ард гарна.</span></label>
    </SaveForm>
  )
}
