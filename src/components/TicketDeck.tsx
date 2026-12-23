import { type PointerEvent, useEffect, useRef, useState } from 'react'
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
  const topCard = () => (isFront ? front : back).current!

  // Эхний гарч ирэх хөдөлгөөн шударсны дараа дахин тоглохгүй
  useEffect(() => {
    const timer = setTimeout(() => setIsDealing(false), 1300)
    return () => clearTimeout(timer)
  }, [])

  function swap(direction: number) {
    if (isMoving.current) return
    isMoving.current = true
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
    top.setPointerCapture(event.pointerId)
    top.style.transition = 'none'
  }
  function onPointerMove(event: PointerEvent) {
    if (startX.current === null) return
    const dx = event.clientX - startX.current
    topCard().style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`
  }
  function onRelease(event: PointerEvent) {
    if (startX.current === null) return
    const dx = event.clientX - startX.current
    startX.current = null
    if (Math.abs(dx) > SWIPE_PX) return swap(Math.sign(dx))
    topCard().style.transition = ''
    topCard().style.transform = ''
  }

  // Хоёр картын гадна тал ижил: хажуугийн хүн хэн imposter болохыг ялгахгүй
  return (
    <>
      <div className={isDealing ? 'deck deal' : 'deck'} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onRelease} onPointerCancel={onRelease}>
        <article ref={back} className={`card secret ${isFront ? 'under' : 'top'}`} aria-label={ticket.isImposter ? 'Imposter' : 'Мэндчилгээ'} aria-hidden={isFront}>
          {ticket.isImposter
            ? <><p className="secret-word">IMPOSTER</p><p className="secret-text">{ticket.text}</p></>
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
      <p className="who deck-hint" hidden={!isFront}>Картаа хажуу тийш шударч ард нь юу байгааг хараарай</p>
      <button type="button" className="step" onClick={() => swap(1)}>{isFront ? 'Ард нь харах' : 'Дугаараа харах'}</button>
    </>
  )
}
