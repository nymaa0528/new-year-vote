import { useState } from 'react'
import { QrLink } from '../../components/QrLink'
import { api } from '../../lib/api'
import { DeleteButton, useAdmin } from './actions'
import { SaveForm } from './SaveForm'
import { formatTeams, parseTeams, teamNamesOf } from './teams'

export function GuestsTab() {
  const { state: { url, qr, voters, lottery: { members } } } = useAdmin()
  const [draft, setDraft] = useState<string | null>(null) // бичиж байх үед шинэчлэлт арчихгүй
  const text = draft ?? formatTeams(members)
  const freeCount = members.filter((m) => !m.team).length
  return (
    <section className="panel guests">
      <div className="side"><QrLink qr={qr} url={url} alt="Санал өгөх хуудасны QR код" fileName="sanal-huraalt-qr.png" /></div>
      <div className="stack">
        <SaveForm className="editor" onSave={async () => api('PUT', '/admin/teams', { teams: parseTeams(text) })} onSaved={() => setDraft(null)}>
          <h2>Санал хураалтын баг</h2>
          <p className="muted">Хүн өөрийн багийн хүнд санал өгөхгүй. Багт ороогүй хүн хэнд ч санал өгнө. Ширээний хуваариас тусдаа.</p>
          <label>Баг, гишүүд <textarea rows={12} placeholder={'BizOps:\nБ.Болд\nД.Сараа\nET1:\nГ.Туяа'} value={text} onChange={(e) => setDraft(e.target.value)} />
            <span className="muted">Багийн нэрийн ард “:” тавина. Доор нь мөр бүрт нэг гишүүн.
              {members.length > 0 && ` ${teamNamesOf(members).length} баг, багт ороогүй ${freeCount} хүн.`}</span></label>
        </SaveForm>
        <div>
          <h2>Бүртгүүлсэн хүн: {voters.length}</h2>
          <p className="muted">Хүнийг хасвал өгсөн саналууд нь устаж, дахин бүртгүүлэх боломжтой болно.</p>
          <ul>
            {voters.map((v) => (
              <li key={v.id} className="voter"><span>{v.name} ({v.answered} санал)</span>
                <DeleteButton path={`/admin/voters/${v.id}`} confirmText={`${v.name}-г хасаж, ${v.answered} саналыг нь устгах уу?`} /></li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
