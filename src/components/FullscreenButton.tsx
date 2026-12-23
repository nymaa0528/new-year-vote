import { useEffect, useState } from 'react'
import { toggleFullscreen } from '../lib/hooks'

const IDLE_MS = 3000

/** Хулгана хөдлөхөд л гарч ирнэ: тайзан дээрх агуулгыг халхлахгүй */
export function FullscreenButton() {
  const [isIdle, setIsIdle] = useState(false)
  useEffect(() => {
    let timer = setTimeout(() => setIsIdle(true), IDLE_MS)
    const wake = () => {
      setIsIdle(false)
      clearTimeout(timer)
      timer = setTimeout(() => setIsIdle(true), IDLE_MS)
    }
    for (const type of ['pointermove', 'pointerdown']) addEventListener(type, wake)
    return () => {
      clearTimeout(timer)
      for (const type of ['pointermove', 'pointerdown']) removeEventListener(type, wake)
    }
  }, [])
  return (
    <button type="button" className="fullscreen" data-idle={isIdle || undefined} aria-keyshortcuts="F" onClick={toggleFullscreen}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      </svg>
      Бүтэн дэлгэц <kbd aria-hidden="true">F</kbd>
    </button>
  )
}
