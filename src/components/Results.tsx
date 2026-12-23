import type { CSSProperties } from 'react'
import type { Result } from '../lib/types'

/** Санал бүрийг гацуурын нэг бөмбөлгөөр харуулсан үр дүн */
export function Results({ results }: { results: Result[] }) {
  const max = Math.max(1, ...results.map((r) => r.votes))
  return (
    <ul>
      {results.map((r) => (
        <li key={r.text} className={r.votes === max ? 'result lead' : 'result'} style={{ '--max': max } as CSSProperties}>
          <span className="result-text">{r.image && <img src={`/images/${r.image}`} alt="" />}{r.text}</span>
          <span className="result-votes">{r.votes}</span>
          <span className="balls">{Array.from({ length: r.votes }, (_, i) => <i key={i} />)}</span>
        </li>
      ))}
    </ul>
  )
}
