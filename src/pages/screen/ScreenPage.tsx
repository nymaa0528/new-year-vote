import { useEffect, useRef, useState } from 'react'
import { Fireworks } from '../../components/Fireworks'
import { FullscreenButton } from '../../components/FullscreenButton'
import { Page } from '../../components/Page'
import { WreathCount } from '../../components/Wreath'
import { api, statusOf } from '../../lib/api'
import { useWinnerCamera } from '../../lib/camera'
import { isFullscreenKey, toggleFullscreen, useAdminState, useKeydown, useTitle } from '../../lib/hooks'
import { getSound } from '../../lib/sound'
import type { AdminState, StageImage } from '../../lib/types'
import { AwardCeremony } from './AwardCeremony'
import { BackdropVideo } from './Backdrop'
import { DubMenu } from './DubMenu'
import { DubPlayer } from './DubPlayer'
import { PrizeWheel } from './PrizeWheel'
import { QuizNight } from './QuizNight'
import { ScoreBoard } from './ScoreBoard'
import { SecretAgents } from './SecretAgents'
import { TitleScreen } from './TitleScreen'

const SLIDE_MS = 10_000
const isPreview = self !== top // удирдлагын жижиг харагдацад дуу, товч хэрэггүй

export default function ScreenPage() {
  useTitle('Тайзны дэлгэц')
  const [sound] = useState(() => (isPreview ? null : getSound()))
  const { state, refresh } = useAdminState(
    1000,
    (error) => {
      if (statusOf(error) === 401) location.href = '/admin'
    },
    () => (sound ? `/admin/state?sound=${sound.isLocked() ? 'locked' : 'ready'}` : '/admin/state'),
  )
  const slides = useSlides(state?.images, state?.screen.imageId)
  const camera = useWinnerCamera(true)

  const volume = state?.sound.volume
  const tests = state?.sound.tests
  const seenTests = useRef<number | null>(null)
  useEffect(() => {
    if (volume !== undefined) sound?.setVolume(volume)
  }, [sound, volume])
  useEffect(() => {
    if (tests === undefined) return
    if (seenTests.current !== null && tests > seenTests.current) sound?.test()
    seenTests.current = tests
  }, [sound, tests])

  const mode = state?.screen.mode
  useEffect(() => () => sound?.hush(), [sound, mode])

  // Аль ч даралт дууг нээнэ, тэр дундаа “Бүтэн дэлгэц”
  useEffect(() => {
    const unlock = () => void sound?.unlock()
    for (const type of ['pointerdown', 'keydown']) addEventListener(type, unlock)
    return () => {
      for (const type of ['pointerdown', 'keydown']) removeEventListener(type, unlock)
    }
  }, [sound])

  async function showScoreStep(scoreStep: number) {
    if (!state || scoreStep < 0 || scoreStep > state.scores.rounds.length) return
    // Сүлжээ түр тасарвал дэлгэц хэвээрээ үлдэнэ
    await api('PATCH', '/admin/screen', { scoreStep }).catch(() => {})
    refresh()
  }

  async function move(step: number) {
    if (!state) return
    const { questions, screen, scores } = state
    if (screen.mode === 'scores') return showScoreStep(scores.step + step)
    if (screen.mode === 'images') {
      if (screen.imageId === null) return slides.move(step)
      // Агентын нууц зураг сумны товчоор санамсаргүй гарахгүй: зөвхөн ижил төрлийн зургууд дундаа солигдоно
      const isInSlides = state.images.find((i) => i.id === screen.imageId)?.inSlides
      const images = state.images.filter((i) => i.inSlides === isInSlides)
      const index = images.findIndex((i) => i.id === screen.imageId)
      await api('PATCH', '/admin/screen', { imageId: images[(index + step + images.length) % images.length].id }).catch(() => {})
      return refresh()
    }
    if (screen.mode !== 'vote' || !questions.length) return
    const index = questions.findIndex((q) => q.id === screen.questionId)
    const questionId = questions[(index + step + questions.length) % questions.length].id
    // Сүлжээ түр тасарвал дэлгэц хэвээрээ үлдэнэ
    await api('PATCH', '/admin/screen', { questionId }).catch(() => {})
    refresh()
  }
  useKeydown((event) => {
    if (event.code === 'ArrowRight') move(1)
    if (event.code === 'ArrowLeft') move(-1)
    if (isFullscreenKey(event)) toggleFullscreen()
  })

  const dubAction = isPreview ? undefined : async (body: object) => {
    await api('PATCH', '/admin/dub', body)
    await refresh()
  }

  return (
    <Page className="screen" mode={state?.screen.mode}>
      <VotePanel state={state} />
      <div className="slides">
        {state && (
          <>
            {state.images.map(({ id, url }) => (
              // Босоо зургийг тайрахгүй, хоосон зайг нь бүдгэрүүлсэн хувилбараар дүүргэнэ
              <figure key={id} className={id === slides.shownId ? 'on' : ''}><img className="blur" src={url} alt="" /><img src={url} alt="" /></figure>
            ))}
            <figure className={slides.shownId === null ? 'greeting on' : 'greeting'}><img src="/logo-light.png" alt="Nasha Tech" /><h1>Шинэ жилийн мэнд хүргэе</h1></figure>
          </>
        )}
        {/* Өөр хэсэгт шилжихэд бичлэг нуугдаад зогсохгүй тул бүр хасна: Game 2-ын бичлэгт сүлжээ, процессор үлдээнэ */}
        {state?.screen.mode === 'images' && <BackdropVideo backdrop={state.screen.backdrop} isPreview={isPreview} />}
      </div>
      <AwardCeremony state={state} sound={sound} camera={camera} />
      <PrizeWheel draw={state?.draw} sound={sound} onAction={isPreview ? undefined : async (method, path, body) => {
        // Алдааг товчны доор харуулна, тэгсэн ч дэлгэцийг серверийн төлөвтэй тааруулна
        try {
          await api(method, path, body)
        } finally {
          await refresh()
        }
      }} />
      <DubPlayer state={state} isPreview={isPreview} onAction={dubAction} />
      <DubMenu dub={state?.dub} isOn={state?.screen.mode === 'dub'} onAction={dubAction} />
      <QuizNight state={state} onAction={isPreview ? undefined : async (body) => {
        // Сүлжээ түр тасарвал дэлгэц хэвээрээ үлдэнэ
        await api('PATCH', '/admin/screen', body).catch(() => {})
        refresh()
      }} />
      <SecretAgents state={state} sound={sound} />
      <ScoreBoard scores={state?.scores} isOn={state?.screen.mode === 'scores'} sound={sound} onStep={isPreview ? undefined : showScoreStep} />
      <TitleScreen mode={state?.screen.mode} />
      {!isPreview && <FullscreenButton />}
    </Page>
  )
}

/** Зураг тогтоосон бол түүн дээрээ зогсоно. Ээлжлэн гарахад агентын нэмээгүй зургууд орохгүй. */
function useSlides(images: StageImage[] = [], pinnedId: number | null = null) {
  const rotation = images.filter((i) => i.inSlides)
  const [currentId, setCurrentId] = useState<number | null>(null)
  const [restarts, setRestarts] = useState(0)
  const position = Math.max(0, rotation.findIndex((i) => i.id === currentId))
  const show = (step: number) => {
    if (rotation.length) setCurrentId(rotation[(position + step + rotation.length) % rotation.length].id)
  }
  const latest = useRef(show)
  useEffect(() => {
    latest.current = show
  })
  useEffect(() => {
    // Болиулахад ээлж тэр зургаасаа үргэлжилнэ
    if (pinnedId !== null) return setCurrentId(pinnedId)
    const timer = setInterval(() => latest.current(1), SLIDE_MS)
    return () => clearInterval(timer)
  }, [restarts, pinnedId])
  return {
    shownId: pinnedId ?? rotation[position]?.id ?? null,
    move(step: number) {
      show(step)
      setRestarts((n) => n + 1)
    },
  }
}

function VotePanel({ state }: { state: AdminState | null }) {
  const question = state?.questions.find((q) => q.id === state.screen.questionId)
  // Дүнг энд харуулахгүй, зөвхөн эцсийн дүнд гаргана
  const isEnded = Boolean(question && !question.isOpen && question.total > 0)
  return (
    <main>
      <section className="scan">
        <img className="logo" src="/logo.png" alt="Nasha Tech" />
        <p>Утасныхаа камераар уншуулж санал өгнө үү</p>
        <img className="qr" src={state?.qr} alt="Санал өгөх хуудасны QR код" />
      </section>
      <section className="stage">
        <Fireworks active={state?.screen.mode === 'vote' && Boolean(question) && !isEnded} />
        <h1>{question ? question.text : state && 'Санал хураалт удахгүй эхэлнэ'}</h1>
        <div className="stage-body">
          {question && (
            <div className="live">
              <WreathCount count={question.total} label="хүн өгсөн байна" />
              <p>{isEnded ? 'Санал хураалт дууслаа' : 'Санал хураалт явагдаж байна'}</p>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
