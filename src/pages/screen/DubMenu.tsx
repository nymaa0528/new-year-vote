import { type CSSProperties, useState } from 'react'
import { messageOf } from '../../lib/api'
import type { Dub } from '../../lib/types'

const TITLE = 'Movie Dubbing'
const PICK_TEXT = 'Баг бүр нэг дугаар сонгоорой. Ард нь ямар кино нуугдаж байгаа вэ?'
const PICKED_TEXT = 'Бүх кино эзнээ оллоо'
const STARTED_TEXT = 'Бэлэн болсон баг тайзан дээр гарна уу'

type Props = { dub?: Dub; isOn: boolean; onAction?: (body: object) => Promise<void> }

/** Game 2: баг бүр дугаар сонгоход зөвхөн тэр карт эргэнэ → бүгд сонгосны дараа аль ч картыг дарж тоглуулна */
export function DubMenu({ dub, isOn, onAction }: Props) {
  const [error, setError] = useState('')
  async function act(body: object) {
    setError('')
    await onAction?.(body).catch((e) => setError(messageOf(e)))
  }
  return (
    <section className={isOn && dub?.view === 'menu' ? 'dub-menu on' : 'dub-menu'}>
      {isOn && dub && <Cards dub={dub} isLocked={!onAction} act={act} />}
      {error && <p className="dub-error" role="alert">{error}</p>}
    </section>
  )
}

function Cards({ dub: { videos, revealed, started, played }, isLocked, act }: { dub: Dub; isLocked: boolean; act: (body: object) => void }) {
  const rows = Math.ceil(videos.length / 5)
  const text = !videos.length ? 'Удахгүй эхэлнэ' : started ? STARTED_TEXT : videos.every((v) => revealed.includes(v.id)) ? PICKED_TEXT : PICK_TEXT
  const size = { '--rows': rows, '--cols': Math.ceil(videos.length / rows) } as CSSProperties
  return (
    <div className="dub-pick">
      <p className="dub-eyebrow">Game 2</p>
      <h1>{TITLE}</h1>
      <p className="dub-text">{text}</p>
      {videos.length > 0 && (
        <ul className="dub-cards" style={size}>
          {videos.map((video, i) => {
            const isRevealed = revealed.includes(video.id)
            const className = `dub-card ${isRevealed ? 'revealed' : ''} ${played.includes(video.id) ? 'played' : ''}`
            return (
              <li key={video.id} className={className}>
                <button type="button" disabled={isLocked || (isRevealed && !started)} aria-label={isRevealed ? `${i + 1}. ${video.name}` : `${i + 1}`}
                  onClick={() => act(isRevealed ? { videoId: video.id } : { reveal: video.id })}>
                  <span className="dub-flip">
                    <span className="dub-face dub-secret"><b>{i + 1}</b></span>
                    {/* Эхний кадр ихэвчлэн хар байдаг тул 5 дахь секундийн кадрыг харуулна */}
                    <span className="dub-face dub-film">
                      <video src={`${video.url}#t=5`} preload="metadata" muted playsInline />
                      <i>{i + 1}</i>
                      <b>{video.name}</b>
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {!isLocked && videos.length > 0 && <button type="button" className="primary" disabled={started || !revealed.length} onClick={() => act({ start: true })}>Start dubbing</button>}
    </div>
  )
}
