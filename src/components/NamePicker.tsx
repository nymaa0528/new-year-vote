import { useState } from 'react'
import type { PersonChoice } from '../lib/types'

type Props = { members: PersonChoice[]; onPick?: (member: PersonChoice) => void }

/** Хүмүүсийн жагсаалтаас нэрээ хайж сонгоно */
export function NamePicker({ members, onPick }: Props) {
  const [query, setQuery] = useState('')
  const matches = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase())
  return (
    <fieldset className="picker">
      <legend>Таны нэр</legend>
      <input type="search" placeholder="Нэрээ хайх" autoComplete="off" aria-label="Нэрээ хайх" value={query} enterKeyHint="search" onChange={(e) => setQuery(e.target.value)}
        // Хайхад дарахад маягт илгээгдэхгүй, гар нуугдаж жагсаалт харагдана
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          e.currentTarget.blur()
        }} />
      <div className="name-list">
        {members.map((m) => (
          <label key={m.id} className="choice name-choice" hidden={!matches(m.name)}>
            <input type="radio" name="member" value={m.id} onChange={() => onPick?.(m)} />
            <span className="ball" />
            <span>{m.name}</span>
            {m.table && <span className="name-table">{m.table}-р ширээ</span>}
          </label>
        ))}
        {!members.some((m) => matches(m.name)) && <p className="who">Ийм нэр олдсонгүй. Зохион байгуулагчид хандана уу.</p>}
      </div>
    </fieldset>
  )
}
