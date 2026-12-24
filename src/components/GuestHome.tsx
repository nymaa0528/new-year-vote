import { type CSSProperties, useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { LotteryState } from '../lib/types'

/** Хариулах асуулт байхгүй үеийн нүүр хуудас. Асуулт нээгдэхэд VotePage өөрөө солино. */
export function GuestHome({ name, answered }: { name: string; answered: number }) {
  return (
    <div className="home">
      <div className="home-greeting">
        <p className="who">{answered ? 'Баярлалаа' : 'Шинэ жилийн мэнд хүргэе'}</p>
        <h1 style={{ '--length': name.length } as CSSProperties}>{name}</h1>
      </div>
      <section className="home-card">
        <h2><i className="home-pulse" aria-hidden="true" />{answered ? 'Таны саналыг бүртгэлээ' : 'Санал хураалт удахгүй эхэлнэ'}</h2>
        {answered > 0 && <div className="balls" role="img" aria-label={`${answered} асуултад санал өгсөн`}>{Array.from({ length: answered }, (_, i) => <i key={i} />)}</div>}
        <p>{answered ? 'Дараагийн асуулт' : 'Асуулт'} нээгдмэгц энд өөрөө гарч ирнэ. Хуудсаа нээлттэй үлдээгээрэй.</p>
      </section>
      <LotteryCard name={name} />
    </div>
  )
}

function LotteryCard({ name }: { name: string }) {
  const [lottery, setLottery] = useState<LotteryState | null>(null)
  useEffect(() => {
    api<LotteryState>('GET', '/lottery').then(setLottery, () => {})
  }, [])
  if (lottery?.ticket) {
    const { number, table, name: holder } = lottery.ticket
    return (
      <a className="home-card home-ticket" href="/lottery">
        <span><small>{holder === name ? 'Таны дугаар' : `${holder}, дугаар`}</small><b>{number}</b></span>
        <span><small>{holder === name ? 'Таны ширээ' : 'Ширээ'}</small><b>{table}</b></span>
        <span className="home-more">Картаа харах</span>
      </a>
    )
  }
  // Дугаараа өөр утсаар авсан хүний нэр жагсаалтад байхгүй: дахин авахыг санал болгохгүй
  if (!lottery?.members.some((m) => m.name === name)) return null
  return (
    <section className="home-card">
      <h2>Сугалааны дугаараа аваагүй байна</h2>
      <a className="home-button" href="/lottery">Дугаараа авах</a>
    </section>
  )
}
