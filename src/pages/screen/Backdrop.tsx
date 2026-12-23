import type { Backdrop } from '../../lib/types'

/** “Зураг” хэсгийн сонголтууд: зургууд автоматаар гүйх, эсвэл тайзны арын гэрлийн бичлэг */
export const BACKDROPS: { id: Backdrop; label: string; video?: string }[] = [
  { id: 'slides', label: 'Автомат зураг' },
  { id: 'artist', label: 'Artist', video: 'RXA4lvA2xlU' },
  { id: 'party', label: 'Party', video: '0cemieJHgxM' },
]

/** YouTube бичлэгийг дуугүй, удирдлагагүй, тасралтгүй давтаж бүтэн дэлгэцээр тоглуулна */
export function BackdropVideo({ backdrop, isPreview }: { backdrop: Backdrop; isPreview: boolean }) {
  const video = BACKDROPS.find((b) => b.id === backdrop)?.video
  if (!video) return null
  // Удирдлагын жижиг харагдацад бичлэг ачаалахгүй, зургийг нь харуулна
  if (isPreview) return <img className="backdrop" src={`https://i.ytimg.com/vi/${video}/hqdefault.jpg`} alt="" />
  const params = new URLSearchParams({
    autoplay: '1', mute: '1', loop: '1', playlist: video, controls: '0', rel: '0', playsinline: '1', disablekb: '1', iv_load_policy: '3',
  })
  return (
    <iframe key={video} className="backdrop" src={`https://www.youtube-nocookie.com/embed/${video}?${params}`}
      title="Тайзны арын бичлэг" allow="autoplay; encrypted-media" tabIndex={-1} />
  )
}
