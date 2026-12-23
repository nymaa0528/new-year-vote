import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { useIdle } from '../../lib/hooks'
import type { AdminState } from '../../lib/types'

/** Бичлэгийг эх дуугүй тоглуулж, хүмүүс микрофоноор дуу оруулна */
export function DubPlayer({ state, isPreview, onAction }: { state: AdminState | null; isPreview: boolean; onAction?: (body: object) => Promise<void> }) {
  const player = useRef<HTMLVideoElement>(null)
  const isPlaying = useRef(false)
  const lastRun = useRef<number | null>(null)
  const [needsClick, setNeedsClick] = useState(false)
  const [brokenUrl, setBrokenUrl] = useState<string>()
  const dub = state?.dub
  const url = dub?.videos.find((v) => v.id === dub.videoId)?.url
  const run = dub?.run
  const shouldPlay = Boolean(url && dub?.playing && state?.screen.mode === 'dub')
  const isMuted = isPreview || needsClick || (dub?.muted ?? true)
  const volume = state?.sound.volume ?? 100

  /** Хуудсан дээр дараагүй бол хөтөч дуутай бичлэг тоглуулахгүй: дуугүй тоглуулаад, дарахыг хүснэ */
  const start = useCallback(() => {
    player.current!.play().catch((error) => {
      if (error.name === 'NotAllowedError') setNeedsClick(true)
    })
  }, [])

  useEffect(() => {
    const video = player.current!
    video.muted = isMuted
    video.volume = volume / 100
    if (isPlaying.current && video.paused) start()
  }, [isMuted, volume, start])

  useEffect(() => {
    if (!needsClick) return
    const unlock = () => setNeedsClick(false)
    addEventListener('click', unlock)
    addEventListener('keydown', unlock)
    return () => {
      removeEventListener('click', unlock)
      removeEventListener('keydown', unlock)
    }
  }, [needsClick])

  useEffect(() => {
    isPlaying.current = false
    if (!url) player.current!.load()
  }, [url])

  useEffect(() => {
    const video = player.current!
    if (run !== undefined && run !== lastRun.current) {
      if (lastRun.current !== null) video.currentTime = 0
      lastRun.current = run
      isPlaying.current = false
    }
    if (shouldPlay === isPlaying.current) return
    isPlaying.current = shouldPlay
    if (shouldPlay) start()
    else video.pause()
  }, [url, run, shouldPlay, start])

  // Нуугдсан tab дахь бичлэгийг хөтөч зогсоодог тул буцаж ирэхэд үргэлжлүүлнэ
  const resume = useCallback(() => {
    const video = player.current!
    if (isPlaying.current && video.paused && !video.ended && !document.hidden) start()
  }, [start])
  useEffect(() => {
    document.addEventListener('visibilitychange', resume)
    return () => document.removeEventListener('visibilitychange', resume)
  }, [resume])

  /** Дууссан бол удирдлагын товч “Тоглуулах” руу буцна */
  function reportEnded() {
    if (!isPreview) api('PATCH', '/admin/dub', { playing: false }).catch(() => {})
  }

  const isBroken = Boolean(url) && brokenUrl === url
  return (
    <section className="dub">
      <video ref={player} src={url} preload="auto" playsInline hidden={!url || isBroken} onEnded={reportEnded} onPause={resume} onError={() => setBrokenUrl(url)} />
      <h1 hidden={Boolean(url)}>Дуб удахгүй эхэлнэ</h1>
      {isBroken && <h1>Энэ бичлэгийг хөтөч тоглуулж чадахгүй байна. H.264 MP4 болгож хөрвүүлнэ үү.</h1>}
      {needsClick && !isPreview && !dub?.muted && <p className="dub-hint">Дуу гаргахын тулд дэлгэц дээр нэг дарна уу</p>}
      {onAction && state?.screen.mode === 'dub' && dub?.view === 'video' && <DubControls isPlaying={dub.playing} onAction={onAction} />}
    </section>
  )
}

/** Тоглож байхад зөвхөн хулгана хөдлөхөд, зогссон үед үргэлж харагдана */
function DubControls({ isPlaying, onAction }: { isPlaying: boolean; onAction: (body: object) => Promise<void> }) {
  const isIdle = useIdle()
  // Сүлжээ түр тасарвал дэлгэц хэвээрээ үлдэнэ, дахин дарж болно
  const act = (body: object) => void onAction(body).catch(() => {})
  return (
    <div className="stage-controls" data-idle={(isIdle && isPlaying) || undefined}>
      <button type="button" onClick={() => act({ menu: true })}>Картууд руу буцах</button>
      <button type="button" onClick={() => act({ playing: !isPlaying })}>{isPlaying ? 'Түр зогсоох' : 'Тоглуулах'}</button>
      <button type="button" onClick={() => act({ restart: true })}>Эхнээс нь</button>
    </div>
  )
}
