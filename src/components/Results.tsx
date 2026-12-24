import type { Result } from '../lib/types'

/** Хариулт бүрийн авсан санал, тэргүүлж байгаагаас нь эхэлж */
export function Results({ results }: { results: Result[] }) {
  const total = results.reduce((sum, r) => sum + r.votes, 0)
  const max = Math.max(1, ...results.map((r) => r.votes))
  return (
    <ul className="results">
      {[...results].sort((a, b) => b.votes - a.votes).map((r) => (
        <li key={r.id ?? r.text} className={r.votes === max ? 'lead' : undefined}>
          {r.image ? <img src={`/images/${r.image}`} alt="" /> : <span className="result-initial" aria-hidden="true">{[...r.text][0]}</span>}
          <span className="result-text">{r.text}</span>
          <span className="result-votes"><b>{r.votes}</b> {total > 0 && `${Math.round((r.votes / total) * 100)}%`}</span>
          <span className="result-bar"><i style={{ width: `${total ? (r.votes / total) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  )
}
