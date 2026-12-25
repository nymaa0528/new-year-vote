import { type ReactNode, useEffect, useRef, useState } from 'react'
import { QUIZ_ROUNDS, QUIZ_STEPS } from '../../lib/quiz'
import { nextPlace, placedResults } from '../../lib/podium'
import { rankTeams, teamName } from '../../lib/scores'
import type { AdminState, ScreenMode, StageImage } from '../../lib/types'
import { BACKDROPS } from '../screen/Backdrop'
import { TITLE_SCREENS } from '../screen/TitleScreen'
import { ConfirmButton, StageButton, TextButton, useAdmin } from './actions'

// Үдэшлэгийн хөтөлбөрийн дарааллаар
const MODES: [ScreenMode, string][] = [
  ['images', 'Зураг'], ['game1', 'Game 1'], ['vote', 'Санал хураалт'], ['dub', 'Game 2'],
  ['game3', 'Game 3'], ['final', 'Шагнал'], ['draw', 'Азтан'], ['hero', 'Нууц агент'],
  ['scores', 'Багийн оноо'],
]

export function ControlTab() {
  const { state, act } = useAdmin()
  const { mode } = state.screen
  return (
    <section className="panel control">
      <div className="control-main">
        <StageAlert state={state} />
        <div className="modes">
          {MODES.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={id === mode} onClick={() => act('PATCH', '/admin/screen', { mode: id })}>{label}</button>
          ))}
        </div>
        {mode === 'images' ? <ImagesControl />
          : mode === 'draw' ? <DrawControl />
          : mode === 'dub' ? <DubControl />
          : mode === 'game1' ? <QuizControl />
          : mode === 'hero' ? <AgentControl />
          : mode === 'scores' ? <ScoresControl />
          : mode === 'game3' ? <ModeNote>Тайзан дээр “{TITLE_SCREENS[mode]}” гэж томоор харагдаж байна.</ModeNote>
          : <QuestionControl />}
        <SoundControl />
      </div>
      <div>
        <div className="preview"><iframe src="/screen" title="Тайзны дэлгэц дээр одоо харагдаж буй зүйл" tabIndex={-1} /></div>
        <a href="/screen" target="_blank">Тайзны дэлгэцийг нээх</a>
      </div>
    </section>
  )
}

/** Зураг: зөвхөн тайзны дэлгэцэн дээр юу гарахыг сонгоно */
function ImagesControl() {
  const { state: { screen, images }, act } = useAdmin()
  const slideCount = images.filter((i) => i.inSlides).length
  const pinned = images.find((i) => i.id === screen.imageId)
  const notes = {
    slides: screen.imageId ? 'Сонгосон зураг дэлгэц дээр тогтсон.'
      : slideCount ? `Дэлгэц дээр ${slideCount} зураг ээлжлэн гарч байна. Аль нэгийг нь үзүүлэх бол доороос дарна уу.` : 'Ээлжлэн гарах зураг алга тул шинэ жилийн мэндчилгээ гарч байна.',
    artist: 'Artist дуулах үеийн тайзны гэрлийн бичлэг гарч байна.',
    party: 'Party-ийн тайзны гэрлийн бичлэг гарч байна.',
    nashatech: 'Nashatech зураг гарч байна.',
    ball: 'Ball зураг гарч байна.',
  }
  return (
    <>
      <ModeNote>{notes[screen.backdrop]}</ModeNote>
      <div className="modes backdrops">
        {BACKDROPS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={id === screen.backdrop} onClick={() => act('PATCH', '/admin/screen', { backdrop: id })}>{label}</button>
        ))}
      </div>
      {screen.backdrop === 'slides' && images.length > 0 && (
        <>
          {screen.imageId && <StageButton className="step" onClick={() => act('PATCH', '/admin/screen', { imageId: null })}>Бүгдийг ээлжлэн гаргах</StageButton>}
          {pinned?.isFromAgent && (
            <StageButton className="step" onClick={() => act('PATCH', `/admin/images/${pinned.id}`, { inSlides: !pinned.inSlides })}>
              {pinned.inSlides ? 'Энэ зургийг ээлжлэн гарахаас хасах' : 'Энэ зургийг ээлжлэн гарах зурагт нэмэх'}
            </StageButton>
          )}
          <ImagePicks title="Тайзны зураг" note="Ээлжлэн гарна." images={images.filter((i) => !i.isFromAgent)} />
          <ImagePicks isAgents title="Нууц агентын зураг" note="Зөвхөн сонгоход гарна. “Ээлжинд” гэсэн нь тайзны зурагтай хамт ээлжлэн гарна."
            images={images.filter((i) => i.isFromAgent).reverse()} />
        </>
      )}
    </>
  )
}

function ImagePicks({ title, note, images, isAgents }: { title: string; note: string; images: StageImage[]; isAgents?: boolean }) {
  const { state: { screen }, act } = useAdmin()
  if (!images.length) return null
  return (
    <section className={isAgents ? 'image-group from-agents' : 'image-group'}>
      <h3>{title}: {images.length}</h3>
      <p>{note}</p>
      <div className="image-picks">
        {images.map(({ id, url, agent, inSlides }, i) => (
          <button key={id} type="button" aria-pressed={id === screen.imageId} aria-label={`${title}, ${i + 1}-р зургийг үзүүлэх`}
            onClick={() => act('PATCH', '/admin/screen', { imageId: id === screen.imageId ? null : id })}>
            <img src={url} alt="" loading="lazy" />
            {isAgents && inSlides && <em>Ээлжинд</em>}
            {agent && <span>{agent}</span>}
          </button>
        ))}
      </div>
    </section>
  )
}

/** Game 1: асуултын цаг, хариултыг тайзан дээр удирдана */
function QuizControl() {
  const { state: { screen }, act } = useAdmin()
  const { quizRevealed, quizPlaying } = screen
  const step = Math.min(screen.quizStep, QUIZ_STEPS.length - 1)
  const { label, round, item } = QUIZ_STEPS[step]
  const patch = (body: object) => act('PATCH', '/admin/screen', body)
  const show = (quizStep: number) => patch({ quizStep })
  return (
    <>
      <ModeNote>
        {!item ? `Дэлгэц дээр “${label}” гарсан.`
          : quizRevealed ? 'Хариулт дэлгэц дээр гарсан.'
          : item.f ? `Дуу дуусмагц ${round!.time} секунд автоматаар эхэлнэ.`
          : quizPlaying ? 'Цаг явж байна.' : `Багууд ${round!.time} секундэд хариулна.`}
      </ModeNote>
      <div className="current">
        <p className="muted">{label}</p>
        <h2>{item ? item.q ?? 'Энэ аль кино вэ?' : round?.desc ?? 'Movie Trivia Night'}</h2>
        {item && (
          <>
            <p>Хариулт: <b>{item.a}</b></p>
            <StageButton className="primary" onClick={() => patch({ quizPlaying: !quizPlaying })}>
              {quizPlaying ? 'Түр зогсоох' : item.f ? 'Дууг тоглуулах' : 'Цагийг эхлүүлэх'}
            </StageButton>
            <StageButton className="step" onClick={() => patch({ quizRestart: true })}>Эхнээс нь эхлүүлэх</StageButton>
            <StageButton className="step" onClick={() => patch({ quizRevealed: !quizRevealed })}>{quizRevealed ? 'Хариултыг нуух' : 'Хариултыг харуулах'}</StageButton>
          </>
        )}
        {!item && step < QUIZ_STEPS.length - 1 && <StageButton className="primary" onClick={() => show(step + 1)}>Эхлэх</StageButton>}
        <Steps previous={step > 0 ? { id: step - 1 } : undefined} next={step < QUIZ_STEPS.length - 1 ? { id: step + 1 } : undefined}
          labels={['Өмнөх', 'Дараах']} onMove={show} />
      </div>
      <div className="modes quiz-steps">
        <button type="button" aria-pressed={step === 0} onClick={() => show(0)}>Нүүр</button>
        {QUIZ_ROUNDS.map((r, i) => (
          <button key={r.id} type="button" aria-pressed={r === round} onClick={() => show(QUIZ_STEPS.findIndex((s) => s.round === r))}>{i + 1}. {r.name}</button>
        ))}
        <button type="button" aria-pressed={step === QUIZ_STEPS.length - 1} onClick={() => show(QUIZ_STEPS.length - 1)}>Төгсгөл</button>
      </div>
    </>
  )
}

function ModeNote({ warning, children }: { warning?: boolean; children: ReactNode }) {
  return <p className={warning ? 'error' : 'muted'}>{children}</p>
}

function Steps({ previous, next, labels, onMove, confirm }: {
  previous?: { id: number }
  next?: { id: number }
  labels: [string, string]
  onMove: (id: number) => Promise<boolean>
  confirm?: boolean
}) {
  const Button = confirm ? ConfirmButton : StageButton
  return (
    <div className="steps">
      <Button className="step" disabled={!previous} onClick={() => onMove(previous!.id)}>{labels[0]}</Button>
      <Button className="step" disabled={!next} onClick={() => onMove(next!.id)}>{labels[1]}</Button>
    </div>
  )
}

function questionNote({ questions, screen, final }: AdminState, q?: AdminState['questions'][number]) {
  if (!questions.length || !q) return { text: 'Асуулт алга. “Асуулт” хэсэгт нэмнэ үү.' }
  if (screen.mode === 'final') {
    if (!q.total) return { text: 'Энэ асуултад санал ирээгүй тул ялагч алга.', warning: true }
    if (q.isPodium && final.revealed) return { text: 'Бүх байр дэлгэц дээр гарсан.' }
    if (final.revealed) return { text: 'Ялагч дэлгэц дээр гарсан.' }
    const places = new Set(placedResults(q).map((r) => r.place)).size
    if (q.isPodium && !final.place && places < 3) {
      return { text: `Санал тэнцсэн эсвэл хүрэлцээгүй тул ${places === 1 ? 'зөвхөн 1-р байр' : 'зөвхөн 2, 1-р байр'} гарна.`, warning: true }
    }
    const music = final.playing ? ', ая тоглож байна' : ''
    if (!final.started) return { text: `Шагналын нэр дэлгэц дээр гарсан${music}. “Эхлэх” дарахад нэр дэвшигчид танилцуулагдана.` }
    if (final.place) return { text: `${final.place}-р байр дэлгэц дээр гарсан${music}.` }
    return { text: `Нэр дэвшигчдийг танилцуулж байна${music}.` }
  }
  if (!q.isOpen) return { text: 'Энэ асуулт хаалттай тул зочид санал өгч чадахгүй.', warning: true }
  return { text: 'Зочид санал өгч байна.' }
}

function CameraShare({ camera }: { camera: AdminState['camera'] }) {
  if (!camera.url || !camera.qr) return null
  return (
    <section className="share camera-share">
      <img src={camera.qr} alt="Ялагчийн камерын QR код" />
      <div>
        <h2>Ялагчийн камер</h2>
        <p>{camera.showing ? 'Утас холбогдсон. Ялагчийг энэ камераар харуулна.' : camera.connected ? 'Утас холбогдсон. Тайзан дээр зураг харагдаж байна.' : 'Утсаараа QR уншуулж, камерын эрх өгнө үү. Эхний удаа HTTPS анхааруулгыг зөвшөөрнө.'}</p>
        <div className="share-links">
          <a href={camera.url} target="_blank">{camera.url}</a>
          <a href={camera.qr} download="camera-qr.png">QR зургийг татах</a>
        </div>
      </div>
    </section>
  )
}

function QuestionControl() {
  const { state, act } = useAdmin()
  const { questions, screen, final } = state
  const isFinal = screen.mode === 'final'
  const q = questions.find((item) => item.id === (isFinal ? final.questionId : screen.questionId))
  const note = questionNote(state, q)
  if (!q) return <ModeNote warning={note.warning}>{note.text}</ModeNote>

  const index = questions.indexOf(q)
  const prefix = isFinal ? 'Шагнал' : 'Асуулт'
  const place = q.isPodium && isFinal ? nextPlace(q, final.place) : undefined
  const noun = isFinal ? 'шагнал' : 'асуулт'
  return (
    <>
      <ModeNote warning={note.warning}>{note.text}</ModeNote>
      <div className="current">
        <p className="muted">{prefix} {index + 1}/{questions.length}, {q.total} санал</p>
        <h2>{isFinal ? q.title || q.text : q.text}</h2>
        {isFinal ? (
          <>
            <StageButton className="step" disabled={final.revealed} onClick={() => act('PATCH', '/admin/screen', { playing: !final.playing })}>
              {final.playing ? 'Ая зогсоох' : 'Ая явуулах'}
            </StageButton>
            {final.started && q.isPodium ? (
              <ConfirmButton key={`place${place}`} className="primary" disabled={!place} onClick={() => act('PATCH', '/admin/screen', { place })}>
                {place ? `${place}-р байрыг гаргах` : final.revealed ? 'Бүх байр гарсан' : 'Санал ирээгүй'}
              </ConfirmButton>
            ) : final.started ? (
              <ConfirmButton key="reveal" className="primary" disabled={final.revealed || !q.total} onClick={() => act('PATCH', '/admin/screen', { revealed: true })}>
                {final.revealed ? 'Ялагч гарсан' : 'Ялагчийг гаргах'}
              </ConfirmButton>
            ) : (
              <StageButton key="start" className="primary" onClick={() => act('PATCH', '/admin/screen', { started: true })}>Эхлэх</StageButton>
            )}
            {!q.isPodium && <CameraShare camera={state.camera} />}
          </>
        ) : (
          <StageButton className="primary" onClick={() => act('PATCH', `/admin/questions/${q.id}`, { isOpen: !q.isOpen })}>
            {q.isOpen ? 'Санал хураалтыг хаах' : 'Санал хураалтыг нээх'}
          </StageButton>
        )}
        <Steps key={screen.mode} confirm={isFinal} previous={questions[index - 1]} next={questions[index + 1]} labels={[`Өмнөх ${noun}`, `Дараагийн ${noun}`]}
          onMove={(questionId) => act('PATCH', '/admin/screen', { questionId })} />
      </div>
    </>
  )
}

/** Нууц агент: асуулт → агент бүр → бүгд хамт */
function AgentControl() {
  const { state: { agents: { list, step, lastStep }, scores: { teams } }, act } = useAdmin()
  if (!list.length) return <ModeNote warning>Дэлгэц дээр зөвхөн асуулт гарч байна. “Агент” хэсэгт агентуудаа сонгоно уу.</ModeNote>
  const agent = list[step - 1]
  const next = list[step]
  const team = agent && teams.find((t) => t.table === agent.table)
  const goTo = (agentStep: number) => act('PATCH', '/admin/screen', { agentStep })
  return (
    <>
      <ModeNote>{!step ? 'Асуулт дэлгэц дээр гарсан.' : agent ? 'Агент дэлгэц дээр илчлэгдсэн.' : 'Бүх агент дэлгэц дээр хамт гарсан.'}</ModeNote>
      <div className="current">
        <p className="muted">{agent ? `Агент ${step}/${list.length}${team ? `, ${teamName(team)}, агентын оноо ${team.agentPoints}` : ''}` : `Нийт ${list.length} агент`}</p>
        <h2>{agent ? agent.name : step ? 'Бүх агент' : 'Багийн нууц агент хэн байсан бэ?'}</h2>
        <StageButton className="primary" disabled={step >= lastStep} onClick={() => goTo(step + 1)}>
          {next ? `${step + 1}-р агентыг илчлэх` : step < lastStep ? 'Бүх агентыг хамт харуулах' : 'Бүгд илчлэгдсэн'}
        </StageButton>
        <StageButton className="step" disabled={!step} onClick={() => goTo(step - 1)}>Буцах</StageButton>
      </div>
    </>
  )
}

/** Багийн оноо: үе бүрийн оноог нэг нэгээр нь цамхаг дээр буулгана */
function ScoresControl() {
  const { state: { scores: { teams, rounds, step } }, act } = useAdmin()
  const goTo = (scoreStep: number) => act('PATCH', '/admin/screen', { scoreStep })
  const winners = rankTeams(teams).filter(({ rank }) => rank === 1).map(({ team }) => teamName(team))
  const isDone = step === rounds.length
  return (
    <>
      <ModeNote>Оноог <a href="#scores">“Оноо”</a> хэсэгт оруулна. Тайзны дэлгэц дээр → товчоор ч үргэлжлүүлж болно.</ModeNote>
      <div className="current">
        <p className="muted">{step ? `Үе ${step}/${rounds.length}` : 'Багууд дэлгэц дээр гарсан'}</p>
        <h2>{!isDone ? rounds[step - 1] ?? 'Багуудын оноо' : winners.length === teams.length ? 'Бүх баг тэнцсэн' : `Ялагч: ${winners.join(', ')}`}</h2>
        <StageButton className="primary" disabled={isDone} onClick={() => goTo(step + 1)}>{isDone ? 'Бүх үе гарсан' : `${rounds[step]}: оноог гаргах`}</StageButton>
        <StageButton className="step" disabled={!step} onClick={() => goTo(step - 1)}>Буцах</StageButton>
      </div>
    </>
  )
}

/** Азтан тодруулах: хүрд эргэж дуусах хүртэл дахин эргүүлэхгүй */
function DrawControl() {
  const { state, act, refresh } = useAdmin()
  const { pool, current, spinMs, removeWinners, winners, shuffling } = state.draw
  const isSpinning = Boolean(current && current.ageMs < spinMs)
  const spinId = isSpinning ? current!.id : null
  const remainingMs = useRef(0)
  useEffect(() => {
    remainingMs.current = current ? spinMs - current.ageMs : 0
  })
  useEffect(() => {
    if (spinId === null) return
    const timer = setTimeout(refresh, remainingMs.current + 100)
    return () => clearTimeout(timer)
  }, [spinId, refresh])

  return (
    <>
      <ModeNote warning={!pool.length}>
        {pool.length ? `Хүрдэн дээр ${pool.length} дугаар байна. ${winners.length} азтан тодорсон.`
          : winners.length ? 'Бүх хүн тодорсон. “Тодорсон хүнийг хүрдээс хасах”-ыг унтраавал дахин эргүүлж болно.'
          : 'Сугалааны дугаар авсан хүн алга.'}
      </ModeNote>
      <div className="current">
        <p className="muted">{isSpinning ? 'Хүрд эргэж байна' : current ? 'Сүүлд тодорсон азтан' : 'Азтан хараахан тодроогүй'}</p>
        <h2>{current && !isSpinning && `${current.number}, ${current.name}, ${current.table}-р ширээ`}</h2>
        {/* Холиж байх үед эргүүлэх товч гарахгүй: эхлээд зогсооно */}
        {shuffling ? (
          <StageButton className="primary" onClick={() => act('PUT', '/admin/draws/shuffle', { active: false })}>Холихыг зогсоох</StageButton>
        ) : (
          <>
            <StageButton className="step" disabled={isSpinning || pool.length < 2} onClick={() => act('PUT', '/admin/draws/shuffle', { active: true })}>
              Дугааруудыг холих
            </StageButton>
            <ConfirmButton className="primary" disabled={isSpinning || !pool.length} onClick={() => act('POST', '/admin/draws')}>
              {isSpinning ? 'Хүрд эргэж байна…' : 'Хүрд эргүүлэх'}
            </ConfirmButton>
          </>
        )}
      </div>
      <Check checked={removeWinners} onChange={(value) => act('PATCH', '/admin/draws', { removeWinners: value })}>Тодорсон хүнийг хүрдээс хасах</Check>
    </>
  )
}

/** Game 2: баг бүрийн сонгосон карт илчлэгдэнэ → бүгд сонгосны дараа бичлэгүүдийг дурын дарааллаар тоглуулна */
function DubControl() {
  const { state, act } = useAdmin()
  const { videos, videoId, view, revealed, started, played, playing, muted } = state.dub
  const index = videos.findIndex((v) => v.id === videoId)
  const video = videos[index]
  const patch = (body: object) => act('PATCH', '/admin/dub', body)
  if (!video) return <ModeNote warning>Бичлэг алга. “Медиа” хэсэгт нэмнэ үү.</ModeNote>
  return (
    <>
      <ModeNote>
        {view === 'video' ? (!playing ? 'Бичлэг зогссон.' : muted ? 'Бичлэг эх дуугүй тоглож байна.' : 'Бичлэг эх дуутайгаа тоглож байна.')
          : started ? 'Тайзан дээр гарсан багийн картыг дарахад бичлэг нь шууд тоглоно.'
          : `Багийн сонгосон дугаарыг дарахад карт нь эргэнэ, бичлэг тоглохгүй. ${revealed.length}/${videos.length} карт илэрсэн.`}
      </ModeNote>
      {view === 'video' ? (
        <div className="current">
          <p className="muted">Карт {index + 1}/{videos.length}</p>
          <h2>{video.name}</h2>
          <StageButton className="step" onClick={() => patch({ restart: true })}>Эхнээс нь тоглуулах</StageButton>
          <StageButton className="primary" onClick={() => patch({ playing: !playing })}>{playing ? 'Түр зогсоох' : 'Тоглуулах'}</StageButton>
          <StageButton className="step" onClick={() => patch({ menu: true })}>Картууд руу буцах</StageButton>
        </div>
      ) : (
        <>
          <div className="modes dub-picks">
            {videos.map(({ id, name }, i) => {
              const isRevealed = revealed.includes(id)
              const status = played.includes(id) ? ' (тоглосон)' : isRevealed && !started ? ' (сонгосон)' : ''
              return (
                <StageButton key={id} disabled={isRevealed && !started} onClick={() => patch(isRevealed ? { videoId: id } : { reveal: id })}>
                  {i + 1}. {name}{status}
                </StageButton>
              )
            })}
          </div>
          {!started && <StageButton className="primary" disabled={!revealed.length} onClick={() => patch({ start: true })}>Start dubbing</StageButton>}
          {revealed.length > 0 && <ConfirmButton className="step" onClick={() => patch({ reset: true })}>Бүх картыг дахин нуух</ConfirmButton>}
        </>
      )}
      <Check checked={muted} onChange={(value) => patch({ muted: value })}>Бичлэгийн эх дууг хаах</Check>
    </>
  )
}

/** Хариу иртэл шинэ утгаа харуулна, амжилтгүй бол буцна */
function Check({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => Promise<boolean>; children: ReactNode }) {
  const [pending, setPending] = useState<boolean | null>(null)
  return (
    <label className="check">
      <input type="checkbox" checked={pending ?? checked} onChange={async (e) => {
        setPending(e.target.checked)
        await onChange(e.target.checked)
        setPending(null)
      }} /> {children}
    </label>
  )
}

const SOUND_STATUS = {
  ready: 'Тайзны дуу бэлэн.',
  locked: 'Дуу гарахгүй байна. Тайзны дэлгэц дээр хаа нэгтээ нэг дарна уу.',
  closed: 'Тайзны дэлгэц нээгдээгүй байна.',
}

function SoundControl() {
  const { state: { sound }, act } = useAdmin()
  const [sliding, setSliding] = useState<number | null>(null) // чирж байх үед шинэчлэлт гулсуурыг буцаахгүй
  const slider = useRef<HTMLInputElement>(null)
  const volume = sliding ?? sound.volume
  // React-ийн onChange нь input үйл явдал тул тавьсан мөчийг жинхэнэ change-ээр барина
  useEffect(() => {
    const input = slider.current!
    const save = async () => {
      await act('PATCH', '/admin/sound', { volume: Number(input.value) })
      setSliding(null)
    }
    input.addEventListener('change', save)
    return () => input.removeEventListener('change', save)
  }, [act])
  return (
    <div className="volume">
      <label>Дуу <input ref={slider} type="range" min="0" max="100" step="5" value={volume} onChange={(e) => setSliding(Number(e.target.value))} />
        <output>{volume ? `${volume}%` : 'Хаасан'}</output></label>
      <div className="row">
        <TextButton disabled={sound.stage !== 'ready' || !sound.volume} onClick={() => act('POST', '/admin/sound/test')}>Дуу шалгах</TextButton>
        <span className={sound.stage === 'ready' ? 'muted' : 'error'}>{SOUND_STATUS[sound.stage]}</span>
      </div>
    </div>
  )
}

/** Дуу хэрэгтэй үед (Game 1, эцсийн дүн, азтан, эх дуутай бичлэг, нууц агентын ая) дуу гарахгүй бол дээд талд тод анхааруулна */
function StageAlert({ state: { screen, dub, sound, agentMusic } }: { state: AdminState }) {
  const isAudible = ['game1', 'final', 'draw', 'scores'].includes(screen.mode) || (screen.mode === 'dub' && !dub.muted) || (screen.mode === 'hero' && agentMusic)
  if (!isAudible || !sound.volume || sound.stage === 'ready') return null
  return (
    <p className="alert" role="alert">
      {sound.stage === 'closed'
        ? 'Тайзны дэлгэц нээгдээгүй тул дуу гарахгүй. “Тайзны дэлгэцийг нээх” дарж тусдаа цонхонд нээнэ үү.'
        : 'Тайзны дэлгэцээс дуу гарахгүй байна. Тайзны дэлгэц дээр хаа нэгтээ нэг дарна уу.'}
    </p>
  )
}
