import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Page } from '../components/Page'
import { api, messageOf } from '../lib/api'
import { haptic } from '../lib/haptics'
import { useTitle } from '../lib/hooks'

const MAX_SIDE = 2560 // тайзны дэлгэцэд хангалттай, Wi-Fi-аар хурдан орно

const UNREADABLE = 'Энэ файлыг нээж чадсангүй. Өөр зураг сонгоно уу.'

type Photo = { key: number; file: File; preview: string; status: 'waiting' | 'sending' | 'sent' | 'failed' }

/** Утасны том зургийг жижгэрүүлнэ. Дахин зурахад байршил зэрэг нууц мэдээлэл нь ч хасагдана. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error(UNREADABLE)
  })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(UNREADABLE))), 'image/jpeg', 0.88))
}

/** Нууц агент зөвхөн зураг илгээх хуудас. Хажуугийн хүн харсан ч агент гэдэг нь мэдэгдэхгүй үгтэй. */
export default function AgentPhotosPage() {
  useTitle('Зураг илгээх')
  const [sentBefore, setSentBefore] = useState<number | null>(null)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const nextKey = useRef(0)
  const isSending = photos.some((p) => p.status === 'sending')

  useEffect(() => {
    api<{ count: number }>('GET', '/agent/photos').then(({ count }) => setSentBefore(count), (e) => setError(messageOf(e)))
  }, [])

  const setStatus = useCallback((key: number, status: Photo['status']) => {
    setPhotos((list) => list.map((p) => (p.key === key ? { ...p, status } : p)))
  }, [])

  // Зургуудыг нэг нэгээр нь илгээнэ
  const next = photos.find((p) => p.status === 'waiting')
  useEffect(() => {
    if (!next || isSending) return
    setStatus(next.key, 'sending')
    shrink(next.file)
      .then((blob) => api('POST', '/agent/photos', blob))
      .then(() => {
        haptic('success')
        setStatus(next.key, 'sent')
      }, (e) => {
        haptic('error')
        setError(messageOf(e))
        setStatus(next.key, 'failed')
      })
  }, [next, isSending, setStatus])

  function add(event: ChangeEvent<HTMLInputElement>) {
    setError('')
    const files = [...(event.target.files ?? [])]
    setPhotos((list) => [
      ...files.map((file) => ({ key: nextKey.current++, file, preview: URL.createObjectURL(file), status: 'waiting' as const })),
      ...list,
    ])
    event.target.value = ''
  }

  const sent = (sentBefore ?? 0) + photos.filter((p) => p.status === 'sent').length
  return (
    <Page className="vote photos-page">
      <main>
        <h1>Зураг илгээх</h1>
        {sentBefore === null ? error && <p className="error">{error}</p> : (
          <>
            <p className="who">Илгээсэн зургийг зөвхөн зохион байгуулагч харна. Дэлгэц дээр гаргах эсэхийг тэр шийднэ.</p>
            <button type="button" className="primary" onClick={() => input.current!.click()}>Зураг авах, сонгох</button>
            {/* HEIC-ийг зориуд оруулаагүй: ингэхэд iPhone өөрөө JPEG болгож өгнө */}
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={add} />
            <p className="who" role="status">{sent ? `Нийт ${sent} зураг илгээсэн` : 'Зураг илгээгээгүй байна'}</p>
            {error && <p className="error" role="alert">{error}</p>}
            <ul className="photo-grid">
              {photos.map(({ key, preview, status }) => (
                <li key={key} data-status={status}>
                  <img src={preview} alt="" />
                  {status === 'failed'
                    ? <button type="button" onClick={() => setStatus(key, 'waiting')}>Дахин илгээх</button>
                    : <span>{status === 'sent' ? 'Илгээсэн' : 'Илгээж байна'}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
        <Link className="who photos-back" to="/lottery">Картаа харах</Link>
      </main>
    </Page>
  )
}
