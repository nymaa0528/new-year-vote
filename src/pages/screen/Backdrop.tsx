import { useState } from 'react'
import type { Backdrop } from '../../lib/types'

/** “Зураг” хэсгийн сонголтууд: зургууд автоматаар гүйх, эсвэл тайзны арын гэрлийн бичлэг */
export const BACKDROPS: { id: Backdrop; label: string; video?: string; image?: string }[] = [
  { id: 'slides', label: 'Автомат зураг' },
  { id: 'artist', label: 'Artist', video: 'RXA4lvA2xlU' },
  { id: 'party', label: 'Party', video: '0cemieJHgxM' },
  { id: 'nashatech', label: 'Nashatech', image: '/backdrops/nashatech.png' },
  { id: 'ball', label: 'Ball', image: '/backdrops/ball.png' },
]

/**
 * Бичлэгийг дуугүй, удирдлагагүй, тасралтгүй давтаж бүтэн дэлгэцээр тоглуулна.
 * Серверт татаж тавьсан файл (backdrops/<id>.mp4) байвал түүнийг, байхгүй бол YouTube-ээс тоглуулна.
 */
export function BackdropVideo({ backdrop, isPreview }: { backdrop: Backdrop; isPreview: boolean }) {
  const [missing, setMissing] = useState<Backdrop | null>(null)
  const item = BACKDROPS.find((b) => b.id === backdrop)
  if (item?.image) return <img className="backdrop" src={item.image} alt="" />
  const video = item?.video
  if (!video) return null
  // Удирдлагын жижиг харагдацад бичлэг ачаалахгүй, зургийг нь харуулна
  if (isPreview) return <img className="backdrop" src={`https://i.ytimg.com/vi/${video}/hqdefault.jpg`} alt="" />
  if (missing !== backdrop) {
    return <video key={backdrop} className="backdrop" src={`/backdrops/${backdrop}.mp4`} autoPlay muted loop playsInline onError={() => setMissing(backdrop)} />
  }
  const params = new URLSearchParams({
    autoplay: '1', mute: '1', loop: '1', playlist: video, controls: '0', rel: '0', playsinline: '1', disablekb: '1', iv_load_policy: '3',
  })
  return (
    <iframe key={video} className="backdrop" src={`https://www.youtube-nocookie.com/embed/${video}?${params}`}
      title="Тайзны арын бичлэг" allow="autoplay; encrypted-media" tabIndex={-1} />
  )
}
