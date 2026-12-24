import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { haptic } from '../lib/haptics'
import type { Ticket } from '../lib/types'

const SWAP_MS = 320
const SWIPE_PX = 70

/** Сугалааны карт: шударвал ард талын карт гарч ирнэ */
export function TicketDeck({ ticket, isNew }: { ticket: Ticket; isNew: boolean }) {
  const [isFront, setIsFront] = useState(true)
  const [isDealing, setIsDealing] = useState(isNew)
  const front = useRef<HTMLElement>(null)
  const back = useRef<HTMLElement>(null)
  const isMoving = useRef(false)
  const startX = useRef<number | null>(null)
  const isPastSwipe = useRef(false)
  const topCard = () => (isFront ? front : back).current!

  // Эхний гарч ирэх хөдөлгөөн шударсны дараа дахин тоглохгүй
  useEffect(() => {
    const timer = setTimeout(() => setIsDealing(false), 1300)
    return () => clearTimeout(timer)
  }, [])

  function swap(direction: number) {
    if (isMoving.current) return
    isMoving.current = true
    haptic('flip')
    const leaving = topCard()
    leaving.style.transition = ''
    leaving.style.transform = `translateX(${direction * 125}%) rotate(${direction * 14}deg)`
    setTimeout(() => {
      setIsFront((value) => !value)
      leaving.style.transform = ''
      isMoving.current = false
    }, SWAP_MS)
  }

  function onPointerDown(event: PointerEvent) {
    const top = topCard()
    if (isMoving.current || !top.contains(event.target as Node)) return
    startX.current = event.clientX
    isPastSwipe.current = false
    top.setPointerCapture(event.pointerId)
    top.style.transition = 'none'
  }
  function onPointerMove(event: PointerEvent) {
    if (startX.current === null) return
    const dx = event.clientX - startX.current
    topCard().style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`
    // Тавихад карт эргэх цэгийг давах, буцах бүрд мэдрүүлнэ
    const isPast = Math.abs(dx) > SWIPE_PX
    if (isPast !== isPastSwipe.current) haptic('tick')
    isPastSwipe.current = isPast
  }
  function onRelease(event: PointerEvent) {
    if (startX.current === null) return
    const dx = event.clientX - startX.current
    startX.current = null
    if (Math.abs(dx) > SWIPE_PX) return swap(Math.sign(dx))
    topCard().style.transition = ''
    topCard().style.transform = ''
  }

  // Хоёр картын гадна тал ижил: хажуугийн хүн нууц агент эсэхийг ялгахгүй
  return (
    <>
      <div className={isDealing ? 'deck deal' : 'deck'} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onRelease} onPointerCancel={onRelease}>
        <article ref={back} className={`card secret ${isFront ? 'under' : 'top'}`} aria-label={ticket.isAgent ? 'Нууц агент' : 'Мэндчилгээ'} aria-hidden={isFront}>
          {ticket.isAgent
            ? <><p className="secret-word">НУУЦ АГЕНТ</p><p className="secret-text">{ticket.text}</p></>
            : <><img src="/logo-mark.png" alt="" draggable={false} /><p className="secret-text greeting-text">{ticket.text}</p></>}
          <p className="secret-table">Таны ширээ: {ticket.table}</p>
        </article>
        <article ref={front} className={`card ticket ${isFront ? 'top' : 'under'}`} aria-label="Сугалааны дугаар" aria-hidden={!isFront}>
          <p className="ticket-label">Сугалааны дугаар</p>
          <b className="ticket-number">{ticket.number}</b>
          <p className="ticket-name">{ticket.name}</p>
          <p className="ticket-table">Таны ширээ <b>{ticket.table}</b></p>
        </article>
      </div>
      <p className="who deck-hint" hidden={!isFront}>Картаа swipe хийж эргүүлээд, ард нь юу бичсэнийг хараарай</p>
      <button type="button" className="step deck-flip" onClick={() => swap(1)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 11a8 8 0 0 1 14-4.5L20 9M20 4v5h-5M20 13a8 8 0 0 1-14 4.5L4 15M4 20v-5h5" />
        </svg>
        {isFront ? 'Картаа эргүүлэх' : 'Дугаараа харах'}
      </button>
      {ticket.isAgent && !isFront && <Link className="agent-photos" to="/photos">Зураг илгээх</Link>}
    </>
  )
}
