import { useRef, useState } from 'react'
import { messageOf, uploadMedia } from '../../lib/api'
import { useAdmin } from './actions'
import { IMAGE_TYPES } from './MediaTab'

export function ImagePicker({ image, onPick, onError }: {
  image: string | null
  onPick: (image: string) => void
  onError: (message: string) => void
}) {
  const { state: { uploads } } = useAdmin()
  const file = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)

  async function pick(picked?: File) {
    if (!picked) return
    setIsUploading(true)
    onError('')
    try {
      onPick((await uploadMedia<{ image: string }>(uploads, 'image', '/admin/option-images', picked)).image)
    } catch (e) {
      onError(messageOf(e))
    }
    setIsUploading(false)
  }
  return (
    <>
      <button type="button" className="pick" disabled={isUploading} aria-label={image ? 'Зургийг солих' : 'Зураг оруулах'} onClick={() => file.current!.click()}>
        {image ? <img src={`/images/${image}`} alt="" /> : 'Зураг'}
      </button>
      <input ref={file} type="file" accept={IMAGE_TYPES} hidden onChange={(e) => {
        pick(e.target.files?.[0])
        e.target.value = ''
      }} />
    </>
  )
}
