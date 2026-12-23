import { toggleFullscreen, useIdle } from '../lib/hooks'

/** Хулгана хөдлөхөд л гарч ирнэ: тайзан дээрх агуулгыг халхлахгүй */
export function FullscreenButton() {
  const isIdle = useIdle()
  return (
    <button type="button" className="fullscreen" data-idle={isIdle || undefined} aria-keyshortcuts="F" onClick={toggleFullscreen}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      </svg>
      Бүтэн дэлгэц <kbd aria-hidden="true">F</kbd>
    </button>
  )
}
