import { useEffect, useRef } from 'react'
import { api } from '../../lib/api'
import type { AdminState } from '../../lib/types'

/** Бичлэгийг эх дуугүй тоглуулж, хүмүүс микрофоноор дуу оруулна */
export function DubPlayer({ state, isPreview }: { state: AdminState | null; isPreview: boolean }) {
  const player = useRef<HTMLVideoElement>(null)
  const isPlaying = useRef(false)
  const lastRun = useRef<number | null>(null)
  const dub = state?.dub
  const url = dub?.videos.find((v) => v.id === dub.videoId)?.url
  const run = dub?.run
  const shouldPlay = Boolean(url && dub?.playing && state?.screen.mode === 'dub')
  const isMuted = isPreview || (dub?.muted ?? true)
  const volume = state?.sound.volume ?? 100

  /** Дууссан, эсвэл хөтөч тоглуулаагүй бол удирдлагын товч “Тоглуулах” руу буцна */
  function reportStopped() {
    if (!isPreview) api('PATCH', '/admin/dub', { playing: false }).catch(() => {})
  }

  useEffect(() => {
    player.current!.muted = isMuted
    player.current!.volume = volume / 100
  }, [isMuted, volume])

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
    if (!shouldPlay) return video.pause()
    video.play().catch((error) => {
      if (error.name !== 'AbortError') reportStopped()
    })
  }, [url, run, shouldPlay])

  return (
    <section className="dub">
      <video ref={player} src={url} preload="auto" playsInline hidden={!url} onEnded={reportStopped} />
      <h1 hidden={Boolean(url)}>Дуб удахгүй эхэлнэ</h1>
    </section>
  )
}
