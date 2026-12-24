import { type ReactNode, useRef, useState } from 'react'
import { messageOf, uploadMedia } from '../../lib/api'
import { DeleteButton, TextButton, useAdmin } from './actions'

export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/gif'

/** Үдэшлэг дээр хар дэлгэц гарахаас сэргийлж, оруулахаас өмнө хөтөч тоглуулж чадахыг шалгана */
function canPlayVideo(file: File) {
  return new Promise<boolean>((resolve) => {
    const video = document.createElement('video')
    const finish = (isPlayable: boolean) => {
      URL.revokeObjectURL(video.src)
      resolve(isPlayable)
    }
    video.preload = 'auto'
    video.muted = true
    video.onloadeddata = () => finish(video.videoWidth > 0)
    video.onerror = () => finish(false)
    video.src = URL.createObjectURL(file)
  })
}

export function MediaTab() {
  const { state: { images, dub, music, agentMusic, uploads }, act } = useAdmin()
  const agentImages = images.filter((i) => i.isFromAgent).reverse()
  return (
    <div className="stack">
      <section className="panel stack">
        <h2>Тайзны зураг</h2>
        <p className="muted">“Зураг” горимд 10 секунд тутамд солигдож гарна.</p>
        <ul className="thumbs">
          {images.filter((i) => !i.isFromAgent).map((image) => (
            <li key={image.id}><img src={image.url} alt="" /><DeleteButton path={`/admin/images/${image.id}`} confirmText="Энэ зургийг устгах уу?" /></li>
          ))}
        </ul>
        <Uploader label="Зураг нэмэх" noun="зургийг" accept={IMAGE_TYPES} multiple upload={(file) => uploadMedia(uploads, 'image', '/admin/images', file)} />
      </section>
      <section className="panel stack from-agents">
        <h2>Нууц агентын зураг: {agentImages.length}</h2>
        <p>{agentImages.length ? 'Агентууд утаснаасаа илгээсэн. “Удирдах” хэсэгт сонгоход тайзан дээр гарна.' : 'Агент картынхаа ард талаас зураг илгээхэд энд орж ирнэ.'}</p>
        <ul className="thumbs">
          {agentImages.map((image) => (
            <li key={image.id}>
              <img src={image.url} alt="" />
              <span>{image.agent}</span>
              <TextButton onClick={() => act('PATCH', `/admin/images/${image.id}`, { inSlides: !image.inSlides })}>{image.inSlides ? 'Ээлжээс хасах' : 'Ээлжинд нэмэх'}</TextButton>
              <DeleteButton path={`/admin/images/${image.id}`} confirmText={`${image.agent ?? 'Агент'}-ын энэ зургийг устгах уу?`}>Устгах</DeleteButton>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel stack">
        <h2>Movie Dubbing бичлэг</h2>
        <p className="muted">“Game 2” хэсэгт тайзны дэлгэц дээр тоглоно. MP4 эсвэл WEBM.</p>
        <ul>
          {dub.videos.map((video) => (
            <li key={video.id} className="voter">
              <a href={video.url} target="_blank">{video.name}</a>
              <DeleteButton path={`/admin/videos/${video.id}`} confirmText={`“${video.name}” бичлэгийг устгах уу?`} />
            </li>
          ))}
        </ul>
        <Uploader label="Бичлэг нэмэх" noun="бичлэгийг" accept="video/mp4,video/webm,video/quicktime" multiple upload={async (file) => {
          if (!(await canPlayVideo(file))) throw new Error('хөтөч тоглуулж чадахгүй байна. H.264 MP4 болгож хөрвүүлнэ үү.')
          const name = file.name.replace(/\.[^.]+$/, '')
          await uploadMedia(uploads, 'video', `/admin/videos?name=${encodeURIComponent(name)}`, file)
        }} />
      </section>
      <MusicPanel title="Эцсийн дүнгийн ая" url={music} path="/admin/music">
        {music ? '“Ая явуулах” дарахад энэ ая тоглож, ялагч гарахад зогсоно.' : 'Ая оруулаагүй тул “Ая явуулах” дарахад бөмбөрийн дуу тоглоно.'}
      </MusicPanel>
      <MusicPanel title="Нууц агентын ая" url={agentMusic} path="/admin/agent-music">
        {agentMusic ? '“Нууц агент” дэлгэц гарсан даруй эхэлж, өөр дэлгэц рүү шилжтэл давтагдана.' : 'Ая оруулаагүй тул “Нууц агент” дэлгэц чимээгүй байна.'}
      </MusicPanel>
    </div>
  )
}

function MusicPanel({ title, url, path, children }: { title: string; url: string; path: string; children: ReactNode }) {
  const { state: { uploads } } = useAdmin()
  return (
    <section className="panel stack">
      <h2>{title}</h2>
      <p className="muted">{children}</p>
      {url && <audio src={url} controls />}
      <Uploader label="Ая оруулах" noun="аяыг" accept="audio/*,.mp3,.m4a,.wav,.ogg" upload={(file) => uploadMedia(uploads, 'audio', path, file)}>
        {url && <DeleteButton path={path} confirmText="Аяыг хасах уу?">Аяыг хасах</DeleteButton>}
      </Uploader>
    </section>
  )
}

function Uploader({ label, noun, accept, multiple, upload, children }: {
  label: string
  noun: string
  accept: string
  multiple?: boolean
  upload: (file: File) => Promise<unknown>
  children?: ReactNode
}) {
  const { refresh, showError } = useAdmin()
  const input = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState('')

  async function uploadAll(files: File[]) {
    const failed: string[] = []
    for (const [i, file] of files.entries()) {
      setStatus(`${i + 1}/${files.length} ${noun} оруулж байна`)
      try {
        await upload(file)
      } catch (e) {
        failed.push(`${file.name}: ${messageOf(e)}`)
      }
    }
    setStatus('')
    if (failed.length) showError(failed.join(' '))
    refresh()
  }
  return (
    <div className="row">
      <button type="button" className="primary" disabled={Boolean(status)} onClick={() => input.current!.click()}>{label}</button>
      {children}
      <span className="muted" role="status">{status}</span>
      <input ref={input} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => {
        uploadAll([...(e.target.files ?? [])])
        e.target.value = ''
      }} />
    </div>
  )
}
