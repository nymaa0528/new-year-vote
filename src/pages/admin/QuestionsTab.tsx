import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Results } from '../../components/Results'
import { api, messageOf, uploadMedia } from '../../lib/api'
import type { Member, Question, Result } from '../../lib/types'
import { DeleteButton, TextButton, useAdmin } from './actions'
import { IMAGE_TYPES } from './MediaTab'
import { squash, teamNamesOf } from './teams'

export function QuestionsTab() {
  const { state: { questions }, act } = useAdmin()
  const [editing, setEditing] = useState<Question | null>(null)
  const [round, setRound] = useState(0) // хадгалсны дараа маягтыг цэвэрлэнэ
  const editor = useRef<HTMLDivElement>(null)

  function edit(question: Question | null) {
    setEditing(question)
    setRound((n) => n + 1)
    if (question) editor.current?.scrollIntoView({ block: 'start' })
  }
  return (
    <div className="stack">
      <div ref={editor} className="editor-anchor"><QuestionEditor key={round} question={editing} onClose={() => edit(null)} /></div>
      <section className="panel">
        <h2>Асуултууд</h2>
        <ul className="questions">
          {!questions.length && <li className="question muted">Асуулт алга. Дээрх хэсэгт эхний асуултаа бичнэ үү.</li>}
          {questions.map((q) => (
            <li key={q.id} className="question">
              <div>{q.title && <p className="award">{q.title}</p>}<h3>{q.text}</h3></div>
              <p className="muted">{q.isOpen ? 'Санал авч байна' : 'Хаасан'}, {q.total} санал</p>
              {q.isFreeText && !q.total && <p>Зочин хариултаа өөрөө бичнэ.</p>}
              <Results results={q.results} />
              <div className="row">
                <TextButton onClick={() => act('PATCH', `/admin/questions/${q.id}`, { isOpen: !q.isOpen })}>{q.isOpen ? 'Хаах' : 'Нээх'}</TextButton>
                <TextButton onClick={() => edit(q)}>Засах</TextButton>
                <DeleteButton path={`/admin/questions/${q.id}`} confirmText={`“${q.text}” асуулт болон ${q.total} саналыг устгах уу?`}>Устгах</DeleteButton>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

type Option = { key: number; text: string; image: string | null; team: string; isNew?: boolean }
let optionKey = 0
const newOption = ({ text = '', image = null, team = null }: Partial<Result> = {}, isNew = false): Option =>
  ({ key: ++optionKey, text, image, team: team ?? '', isNew })

function QuestionEditor({ question, onClose }: { question: Question | null; onClose: () => void }) {
  const { state: { lottery }, refresh } = useAdmin()
  const [isFree, setIsFree] = useState(question?.isFreeText ?? false)
  const [options, setOptions] = useState<Option[]>(() =>
    question && !question.isFreeText ? question.results.map((r) => newOption(r)) : [newOption(), newOption()])
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLInputElement>(null)
  const isLocked = Boolean(question?.total)

  useEffect(() => {
    if (question) title.current!.focus({ preventScroll: true })
  }, [question])

  const update = (key: number, change: Partial<Option>) => setOptions((all) => all.map((o) => (o.key === key ? { ...o, ...change } : o)))
  const add = () => setOptions((all) => [...all, newOption({}, true)])

  function onEnter(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (isLocked) return
    const next = list.current!.querySelectorAll<HTMLInputElement>('[name=option]')[index + 1]
    if (next) next.focus()
    else add()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const sent = isFree ? [] : options.map((o) => ({ text: o.text, image: o.image, team: o.team || null }))
    setError('')
    if (sent.some((o) => o.image && !o.text.trim())) return setError('Зурагтай хариулт бүрд нэр бичнэ үү.')
    if (!isFree && sent.filter((o) => o.text.trim()).length < 2) return setError('Дор хаяж 2 хариулт бичнэ үү.')
    setIsSaving(true)
    try {
      await api(question ? 'PUT' : 'POST', question ? `/admin/questions/${question.id}` : '/admin/questions', {
        title: data.get('title'),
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
    <form className="panel editor" onSubmit={submit}>
      <h2>{question ? 'Асуулт засах' : 'Шинэ асуулт'}</h2>
      {isLocked && <p className="muted">Санал орсон тул асуулт, хариултын бичгийг өөрчлөхгүй. Шагналын нэр, зургийг сольж болно.</p>}
      <label>Шагналын нэр <input name="title" maxLength={80} placeholder="Жишээ нь: Шилдэг эрэгтэй" defaultValue={question?.title} ref={title} />
        <span className="muted">Эцсийн дүнд асуултын оронд гарна.</span></label>
      <label>Асуулт <input name="text" maxLength={200} placeholder="Жишээ нь: Оны шилдэг эрэгтэй хэн бэ?" defaultValue={question?.text} readOnly={isLocked} /></label>
      <fieldset className="types">
        <label><input type="radio" name="type" checked={!isFree} disabled={isLocked} onChange={() => setIsFree(false)} /> Хариултаас сонгоно</label>
        <label><input type="radio" name="type" checked={isFree} disabled={isLocked} onChange={() => setIsFree(true)} /> Зочин өөрөө бичнэ</label>
      </fieldset>
      {!isFree && (
        <div className="editor-options">
          <span>Хариултууд</span>
          <div className="editor-options" ref={list}>
            {options.map((option, i) => (
              <OptionRow key={option.key} option={option} members={lottery.members} isLocked={isLocked} onError={setError}
                onChange={(change) => update(option.key, change)} onKeyDown={(event) => onEnter(event, i)}
                onRemove={() => setOptions((all) => all.filter((o) => o.key !== option.key))} />
            ))}
          </div>
          {!isLocked && <div><TextButton onClick={add}>Хариулт нэмэх</TextButton></div>}
        </div>
      )}
      <p className="error" role="alert">{error}</p>
      <div className="row">
        <button className="primary" disabled={isSaving}>Хадгалах</button>
        {question && <TextButton onClick={onClose}>Болих</TextButton>}
      </div>
    </form>
  )
}

function OptionRow({ option, members, isLocked, onChange, onKeyDown, onRemove, onError }: {
  option: Option
  members: Member[]
  isLocked: boolean
  onChange: (change: Partial<Option>) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  onRemove: () => void
  onError: (message: string) => void
}) {
  const { state: { uploads } } = useAdmin()
  const file = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)
  const teams = [...new Set([...teamNamesOf(members), option.team].filter(Boolean))]
  const memberTeams = useMemo(() => new Map(members.filter((m) => m.team).map((m) => [squash(m.name), m.team!])), [members])

  async function pick(picked?: File) {
    if (!picked) return
    setIsUploading(true)
    onError('')
    try {
      onChange({ image: (await uploadMedia<{ image: string }>(uploads, 'image', '/admin/option-images', picked)).image })
    } catch (e) {
      onError(messageOf(e))
    }
    setIsUploading(false)
  }
  return (
    <div className="option-row">
      <button type="button" className="pick" disabled={isUploading} aria-label={option.image ? 'Зургийг солих' : 'Зураг оруулах'} onClick={() => file.current!.click()}>
        {option.image ? <img src={`/images/${option.image}`} alt="" /> : 'Зураг'}
      </button>
      <input ref={file} type="file" accept={IMAGE_TYPES} hidden onChange={(e) => {
        pick(e.target.files?.[0])
        e.target.value = ''
      }} />
      <input name="option" value={option.text} maxLength={100} aria-label="Хариулт" readOnly={isLocked} autoFocus={option.isNew} onKeyDown={onKeyDown}
        // Хүний нэр бичихэд баг нь өөрөө сонгогдоно
        onChange={(e) => onChange({ text: e.target.value, team: memberTeams.get(squash(e.target.value)) ?? option.team })} />
      <select aria-label="Баг" value={option.team} onChange={(e) => onChange({ team: e.target.value })}>
        <option value="">Баггүй</option>
        {teams.map((team) => <option key={team}>{team}</option>)}
      </select>
      {!isLocked && <TextButton onClick={onRemove}>Хасах</TextButton>}
    </div>
  )
}
