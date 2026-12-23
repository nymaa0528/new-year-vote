import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { TextButton, useAdmin } from './actions'
import { ImagePicker } from './ImagePicker'
import { SaveForm } from './SaveForm'

type Row = { id: number; points: string; image: string | null }

/** Үдэшлэгээс өмнө нууц агентуудаа сонгож, дараа нь оноог нь оруулна */
export function AgentsTab() {
  const { state: { agents, lottery: { members } }, showError } = useAdmin()
  const [draft, setDraft] = useState<Row[] | null>(null) // бичиж байх үед шинэчлэлт арчихгүй
  const rows = draft ?? agents.list.map(({ id, points, image }) => ({ id, points: String(points), image }))
  const latestRows = useRef(rows)
  useEffect(() => {
    latestRows.current = rows
  })
  // Зураг орж дуусахад өөр мөр засагдсан байж болох тул хамгийн сүүлийн жагсаалтыг өөрчилнө
  const update = (id: number, change: Partial<Row>) => setDraft(latestRows.current.map((r) => (r.id === id ? { ...r, ...change } : r)))
  const describe = (id: number) => {
    const member = members.find((m) => m.id === id)
    const table = member?.table ?? member?.assignedTable
    return { name: member?.name, table: table ? `${table}-р ширээ` : 'Ширээгээ сонгоогүй' }
  }

  return (
    <SaveForm className="panel editor" onSaved={() => setDraft(null)} onSave={() => api('PUT', '/admin/agents', {
      agents: rows.map(({ id, points, image }) => ({ id, points: Number(points), image })),
    })}>
      <h2>Нууц агентууд: {rows.length}</h2>
      <p className="muted">Зочид сугалаагаа авахаас өмнө сонгоно уу. Агентын картын ард “НУУЦ АГЕНТ” гэж гарна. Оноог үдэшлэгийн үеэр оруулж болно.</p>
      {rows.length > 0 && (
        <ul className="editor-options">
          {rows.map((row) => {
            const { name, table } = describe(row.id)
            return (
              <li key={row.id} className="agent-row">
                <ImagePicker image={row.image} onPick={(image) => update(row.id, { image })} onError={showError} />
                <span><b>{name}</b><br /><span className="muted">{table}</span></span>
                <label>Оноо <input type="number" inputMode="numeric" min="0" max="99999" step="1" value={row.points} onChange={(e) => update(row.id, { points: e.target.value })} /></label>
                <TextButton onClick={() => setDraft(rows.filter((r) => r.id !== row.id))}>Хасах</TextButton>
              </li>
            )
          })}
        </ul>
      )}
      <label>Агент нэмэх
        <select value="" onChange={(e) => setDraft([...rows, { id: Number(e.target.value), points: '0', image: null }])}>
          <option value="" disabled>Нэр сонгоно уу</option>
          {members.filter((m) => !rows.some((r) => r.id === m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}, {describe(m.id).table}</option>)}
        </select>
      </label>
    </SaveForm>
  )
}
