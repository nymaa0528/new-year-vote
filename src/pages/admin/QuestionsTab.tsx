import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Results } from '../../components/Results'
import { api, messageOf } from '../../lib/api'
import type { Member, Question, Result } from '../../lib/types'
import { DeleteButton, TextButton, useAdmin } from './actions'
import { ImagePicker } from './ImagePicker'
import { squash, teamNamesOf } from './teams'

export function QuestionsTab() {
  const { state: { questions } } = useAdmin()
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const isAdding = editing === 'new' || !questions.length
  return (
    <div className="stack">
      {isAdding
        ? <QuestionEditor question={null} onClose={() => setEditing(null)} canCancel={questions.length > 0} />
        : <div><button type="button" className="primary" onClick={() => setEditing('new')}>Асуулт нэмэх</button></div>}
      {questions.map((q, i) => q.id === editing
        ? <QuestionEditor key={q.id} question={q} onClose={() => setEditing(null)} canCancel />
        : <QuestionCard key={q.id} question={q} number={i + 1} onEdit={() => setEditing(q.id)} />)}
    </div>
  )
}

function QuestionCard({ question: q, number, onEdit }: { question: Question; number: number; onEdit: () => void }) {
  const { act } = useAdmin()
  return (
    <section className="panel question-card">
      <header>
        <div>
          <h2>{number}. {q.text}</h2>
          {q.title && <p className="muted">Шагнал: {q.title}</p>}
          {q.isPodium && <p className="muted">1, 2, 3-р байр шалгаруулна</p>}
        </div>
        <p className={q.isOpen ? 'status open' : 'status'}>{q.isOpen ? 'Санал авч байна' : 'Хаалттай'}</p>
      </header>
      <p className="question-total"><b>{q.total}</b> санал</p>
      {q.results.length ? <Results results={q.results} /> : <p className="muted">Зочин хариултаа өөрөө бичнэ. Одоогоор санал ирээгүй.</p>}
      <div className="row">
        <TextButton onClick={onEdit}>Засах</TextButton>
        <TextButton onClick={() => act('PATCH', `/admin/questions/${q.id}`, { isOpen: !q.isOpen })}>{q.isOpen ? 'Санал хураалтыг хаах' : 'Санал хураалтыг нээх'}</TextButton>
        <DeleteButton path={`/admin/questions/${q.id}`} confirmText={`“${q.text}” асуулт болон ${q.total} саналыг устгах уу?`}>Устгах</DeleteButton>
      </div>
    </section>
  )
}

type Option = { key: number; id?: number; votes: number; savedText: string; text: string; image: string | null; team: string; isNew?: boolean }
let optionKey = 0
const newOption = ({ id, votes = 0, text = '', image = null, team = null }: Partial<Result> = {}, isNew = false): Option =>
  ({ key: ++optionKey, id, votes, savedText: text, text, image, team: team ?? '', isNew })

function QuestionEditor({ question, onClose, canCancel }: { question: Question | null; onClose: () => void; canCancel: boolean }) {
  const { state: { lottery }, refresh } = useAdmin()
  const [isFree, setIsFree] = useState(question?.isFreeText ?? false)
  const [options, setOptions] = useState<Option[]>(() =>
    question && !question.isFreeText ? question.results.map((r) => newOption(r)) : [newOption(), newOption()])
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const hasVotes = Boolean(question?.total)

  useEffect(() => {
    form.current!.querySelector<HTMLInputElement>('[name=text]')!.focus()
  }, [])

  const update = (key: number, change: Partial<Option>) => setOptions((all) => all.map((o) => (o.key === key ? { ...o, ...change } : o)))
  const add = () => setOptions((all) => [...all, newOption({}, true)])

  function onEnter(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    const next = list.current!.querySelectorAll<HTMLInputElement>('[name=option]')[index + 1]
    if (next) next.focus()
    else add()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const sent = isFree ? [] : options.map((o) => ({ id: o.id, text: o.text, image: o.image, team: o.team || null }))
    setError('')
    if (sent.some((o) => o.image && !o.text.trim())) return setError('Зурагтай хариулт бүрд нэр бичнэ үү.')
    if (!isFree && sent.filter((o) => o.text.trim()).length < 2) return setError('Дор хаяж 2 хариулт бичнэ үү.')
    const renamed = options.filter((o) => o.votes > 0 && o.text.trim() !== o.savedText)
    if (renamed.length && !confirm(`Өгсөн санал шинэ нэр дээр үлдэнэ:\n${renamed.map((o) => `${o.savedText} → ${o.text.trim()} (${o.votes} санал)`).join('\n')}\nҮргэлжлүүлэх үү?`)) return
    setIsSaving(true)
    try {
      await api(question ? 'PUT' : 'POST', question ? `/admin/questions/${question.id}` : '/admin/questions', {
        title: data.get('title'),
        isPodium: data.has('isPodium'),
        text: data.get('text'),
        options: sent,
      })
      await refresh()
      onClose()
    } catch (e) {
      setError(messageOf(e))
      setIsSaving(false)
    }
  }

  return (
    <form ref={form} className="panel editor" onSubmit={submit}>
      <h2>{question ? 'Асуулт засах' : 'Шинэ асуулт'}</h2>
      {hasVotes && <p className="muted">{question!.total} санал орсон. Бичгийг засахад санал хэвээр үлдэнэ. Санал авсан хариултыг хасах боломжгүй.</p>}
      <label>Асуулт <input name="text" maxLength={200} placeholder="Жишээ нь: Оны шилдэг эрэгтэй хэн бэ?" defaultValue={question?.text} /></label>
      <label>Шагналын нэр <input name="title" maxLength={80} placeholder="Жишээ нь: Шилдэг эрэгтэй" defaultValue={question?.title} />
        <span className="muted">Эцсийн дүнд асуултын оронд гарна.</span></label>
      <fieldset className="types">
        <label><input type="checkbox" name="isPodium" defaultChecked={question?.isPodium} /> 1, 2, 3-р байр шалгаруулна</label>
      </fieldset>
      <fieldset className="types">
        <label><input type="radio" name="type" checked={!isFree} disabled={hasVotes} onChange={() => setIsFree(false)} /> Хариултаас сонгоно</label>
        <label><input type="radio" name="type" checked={isFree} disabled={hasVotes} onChange={() => setIsFree(true)} /> Зочин өөрөө бичнэ</label>
      </fieldset>
      {!isFree && (
        <div className="editor-options">
          <span>Хариултууд</span>
          <div className="editor-options" ref={list}>
            {options.map((option, i) => (
              <OptionRow key={option.key} option={option} members={lottery.members} onError={setError}
                onChange={(change) => update(option.key, change)} onKeyDown={(event) => onEnter(event, i)}
                onRemove={() => setOptions((all) => all.filter((o) => o.key !== option.key))} />
            ))}
          </div>
          <div><TextButton onClick={add}>Хариулт нэмэх</TextButton></div>
        </div>
      )}
      <p className="error" role="alert">{error}</p>
      <div className="row">
        <button className="primary" disabled={isSaving}>Хадгалах</button>
        {canCancel && <TextButton onClick={onClose}>Болих</TextButton>}
      </div>
    </form>
  )
}

function OptionRow({ option, members, onChange, onKeyDown, onRemove, onError }: {
  option: Option
  members: Member[]
  onChange: (change: Partial<Option>) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  onRemove: () => void
  onError: (message: string) => void
}) {
  const teams = [...new Set([...teamNamesOf(members), option.team].filter(Boolean))]
  const memberTeams = useMemo(() => new Map(members.filter((m) => m.team).map((m) => [squash(m.name), m.team!])), [members])

  return (
    <div className="option-row">
      <ImagePicker image={option.image} onPick={(image) => onChange({ image })} onError={onError} />
      <input name="option" value={option.text} maxLength={100} aria-label="Хариулт" autoFocus={option.isNew} onKeyDown={onKeyDown}
        // Хүний нэр бичихэд баг нь өөрөө сонгогдоно
        onChange={(e) => onChange({ text: e.target.value, team: memberTeams.get(squash(e.target.value)) ?? option.team })} />
      <select aria-label="Баг" value={option.team} onChange={(e) => onChange({ team: e.target.value })}>
        <option value="">Баггүй</option>
        {teams.map((team) => <option key={team}>{team}</option>)}
      </select>
      {option.votes ? <span className="option-votes">{option.votes} санал</span> : <TextButton onClick={onRemove}>Хасах</TextButton>}
    </div>
  )
}
