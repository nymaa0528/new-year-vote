import { type FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useConfirmPerson } from '../components/ConfirmPerson'
import { Fireworks } from '../components/Fireworks'
import { NamePicker } from '../components/NamePicker'
import { Page } from '../components/Page'
import { TicketDeck } from '../components/TicketDeck'
import { Wreath } from '../components/Wreath'
import { api, messageOf, statusOf } from '../lib/api'
import { useTitle } from '../lib/hooks'
import type { LotteryState, PersonChoice, Ticket } from '../lib/types'

const CELEBRATE_MS = 3500
const REEL_LENGTH = 28
const REEL_MS = 3600

type View =
  | { name: 'loading' }
  | { name: 'error'; message: string }
  | { name: 'pick'; members: PersonChoice[]; tables: number }
  | { name: 'spin'; ticket: Ticket; poolSize: number }
  | { name: 'card'; ticket: Ticket; isNew: boolean }

export default function LotteryPage() {
  useTitle('Сугалааны дугаар')
  const [view, setView] = useState<View>({ name: 'loading' })
  const [isCelebrating, setIsCelebrating] = useState(false)

  const start = useCallback(async () => {
    try {
      const state = await api<LotteryState>('GET', '/lottery')
      setView(state.ticket
        ? { name: 'card', ticket: state.ticket, isNew: false }
        : { name: 'pick', members: state.members, tables: state.tables })
    } catch (e) {
      setView({ name: 'error', message: messageOf(e) })
    }
  }, [])
  useEffect(() => void start(), [start])
  useLayoutEffect(() => void scrollTo(0, 0), [view])

  useEffect(() => {
    if (!isCelebrating) return
    const timer = setTimeout(() => setIsCelebrating(false), CELEBRATE_MS)
    return () => clearTimeout(timer)
  }, [isCelebrating])

  const showCard = useCallback((ticket: Ticket) => {
    navigator.vibrate?.(80)
    setIsCelebrating(true)
    setView({ name: 'card', ticket, isNew: true })
  }, [])

  return (
    <Page className="vote lottery" view={view.name === 'spin' || view.name === 'card' ? view.name : 'pick'}>
      <Fireworks active={isCelebrating} className="lottery-fireworks" />
      <main>
        <img className="logo" src="/logo-light.png" alt="Nasha Tech" />
        <div id="app">
          {view.name === 'error' && <p className="error">{view.message}</p>}
          {view.name === 'pick' && (view.members.length
            ? <PickForm members={view.members} tables={view.tables} onStale={start}
                onTicket={(ticket) => setView({ name: 'spin', ticket, poolSize: Math.max(50, view.members.length) })} />
            : <><h1>Сугалаа удахгүй эхэлнэ</h1><p className="who">Хэсэг хүлээгээд хуудсаа дахин ачаална уу.</p></>)}
          {view.name === 'spin' && <NumberReel ticket={view.ticket} poolSize={view.poolSize} onDone={showCard} />}
          {view.name === 'card' && <TicketDeck ticket={view.ticket} isNew={view.isNew} />}
        </div>
      </main>
    </Page>
  )
}

function PickForm({ members, tables, onTicket, onStale }: {
  members: PersonChoice[]
  tables: number
  onTicket: (ticket: Ticket) => void
  onStale: () => void
}) {
  const [picked, setPicked] = useState<PersonChoice | null>(null)
  const [error, setError] = useState('')
  const [isSending, setIsSending] = useState(false)
  const { ask, dialog } = useConfirmPerson()
  const tablePicker = useRef<HTMLFieldSetElement>(null)
  // Ширээ нь хуваарилагдсан хүнд ширээ сонгуулахгүй
  const needsTable = Boolean(picked && !picked.table)
  useEffect(() => {
    if (needsTable) tablePicker.current!.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [needsTable])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const table = Number(new FormData(event.currentTarget).get('table'))
    setError('')
    if (!picked) return setError('Нэрээ сонгоно уу.')
    if (!picked.table && !table) return setError('Ширээгээ сонгоно уу.')
    if (!(await ask({ name: picked.name, table: picked.table || table }))) return
    setIsSending(true)
    try {
      const { ticket } = await api<{ ticket: Ticket }>('POST', '/lottery', { memberId: picked.id, table })
      onTicket(ticket)
    } catch (e) {
      setError(messageOf(e))
      setIsSending(false)
      // Өөр хүн авсан нэрийг жагсаалтаас хасна
      if (statusOf(e) === 409) setTimeout(onStale, 2500)
    }
  }
  return (
    <form noValidate onSubmit={submit} key={members.map((m) => m.id).join()}>
      {dialog}
      <h1>Сугалааны дугаар авах</h1>
      <NamePicker members={members} onPick={setPicked} />
      <fieldset ref={tablePicker} className="picker" hidden={!needsTable}>
        <legend>Таны ширээ</legend>
        <div className="tables">
          {Array.from({ length: tables }, (_, i) => (
            <label key={i} className="table-choice"><input type="radio" name="table" value={i + 1} /><span>{i + 1}</span></label>
          ))}
        </div>
      </fieldset>
      <p className="who">Нэг хүн нэг л дугаар авна. Нэр, ширээгээ зөв сонгосон эсэхээ шалгаарай.</p>
      <div className="submit-bar">
        <p className="error" role="alert">{error}</p>
        <button className="primary" disabled={isSending}>Сугалааны дугаар авах</button>
      </div>
    </form>
  )
}

/** Тоонууд эргэлдэж, азын дугаар дээр зогсоно */
function NumberReel({ ticket, poolSize, onDone }: { ticket: Ticket; poolSize: number; onDone: (ticket: Ticket) => void }) {
  const [numbers] = useState(() => Array.from({ length: REEL_LENGTH }, () => 1 + Math.floor(Math.random() * poolSize)))
  const [isRolling, setIsRolling] = useState(false)
  useEffect(() => {
    const isReduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const roll = setTimeout(() => setIsRolling(true), 60)
    const done = setTimeout(() => onDone(ticket), isReduced ? 0 : 60 + REEL_MS)
    return () => {
      clearTimeout(roll)
      clearTimeout(done)
    }
  }, [ticket, onDone])
  return (
    <div className="spinner">
      <Wreath>
        <div className="reel">
          <div className="strip" style={isRolling ? { transform: `translateY(${-REEL_LENGTH}em)` } : undefined}>
            {[...numbers, ticket.number].map((n, i) => <span key={i}>{n}</span>)}
          </div>
        </div>
      </Wreath>
      <p>Таны азын дугаар…</p>
    </div>
  )
}
