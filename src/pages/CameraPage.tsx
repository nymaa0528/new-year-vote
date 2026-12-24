import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Page } from '../components/Page'
import { api, messageOf, statusOf } from '../lib/api'
import { publishCamera } from '../lib/camera'
import { useTitle } from '../lib/hooks'

type Access = 'unknown' | 'denied' | 'granted'
type Link = 'idle' | 'waiting' | 'live'
type Publisher = ReturnType<typeof publishCamera>

export default function CameraPage() {
  useTitle('Ялагчийн камер')
  const [access, setAccess] = useState<Access>('unknown')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [showing, setShowing] = useState(false)
  const [link, setLink] = useState<Link>('idle')
  const [error, setError] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const publisher = useRef<Publisher | null>(null)
  const wake = useRef<WakeLockSentinel | undefined>(undefined)
  streamRef.current = stream

  useEffect(() => {
    api('GET', '/admin/state').then(() => setAccess('granted'), (e) => {
      if (statusOf(e) === 401) setAccess('denied')
      else setError(messageOf(e))
    })
  }, [])

  useEffect(() => {
    const el = video.current
    if (!el) return
    el.srcObject = stream
    if (stream) void el.play().catch(() => {})
  }, [stream])

  useEffect(() => () => {
    publisher.current?.stop()
    wake.current?.release()
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  async function onLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await api('POST', '/admin/login', { password: new FormData(event.currentTarget).get('password') })
      setAccess('granted')
    } catch (e) {
      setError(messageOf(e))
    }
  }

  async function startCamera() {
    setError('')
    if (stream && publisher.current) {
      publisher.current.show(true)
      setShowing(true)
      return
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      publisher.current?.stop()
      publisher.current = publishCamera(media, setLink)
      setStream(media)
      setShowing(true)
      wake.current = await navigator.wakeLock?.request('screen').catch(() => undefined)
    } catch {
      setError('Камер нээж чадсангүй. Хөтөч камерын эрх асуувал зөвшөөрнө үү.')
    }
  }

  function stopCamera() {
    publisher.current?.show(false)
    setShowing(false)
    setError('')
  }

  const status = error || (!showing ? 'Тайзан дээр зураг харагдаж байна' : link === 'live' ? 'Шууд дамжуулж байна' : link === 'waiting' ? 'Тайзны дэлгэцийг хүлээж байна' : 'Камер нээгдэж байна')

  return (
    <Page className="vote camera-page">
      {access === 'denied' && (
        <form className="login" onSubmit={onLogin}>
          <img className="logo" src="/logo.png" alt="Nasha Tech" />
          <h1>Ялагчийн камер</h1>
          <label>Нууц үг <input type="password" name="password" autoComplete="current-password" /></label>
          <p className="error" role="alert">{error}</p>
          <button className="primary">Нэвтрэх</button>
        </form>
      )}
      {access === 'granted' && (
        <main>
          <h1>Ялагчийн камер</h1>
          {!stream ? (
            <>
              <p className="who">Ялагчийг тайзны дэлгэцэд харуулахын тулд камераа нээнэ үү.</p>
              {error && <p className="error" role="alert">{error}</p>}
              <button type="button" className="primary" onClick={() => void startCamera()}>Камер нээх</button>
            </>
          ) : (
            <>
              <video ref={video} className="camera-preview" autoPlay muted playsInline />
              <p className="who" role="status">{status}</p>
              {showing
                ? <button type="button" className="primary" onClick={stopCamera}>Зогсоох</button>
                : <button type="button" className="primary" onClick={() => void startCamera()}>Эхлэх</button>}
            </>
          )}
        </main>
      )}
    </Page>
  )
}
