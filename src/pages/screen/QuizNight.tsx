import { useEffect, useRef, useState } from 'react'
import { useKeydown } from '../../lib/hooks'
import { QUIZ_ROUNDS, QUIZ_STEPS, type QuizRound } from '../../lib/quiz'
import type { AdminState } from '../../lib/types'

type GameWindow = Window & {
  setup(options: { rounds: QuizRound[]; act: (body: object) => void; muted: boolean }): void
  show(state: { step: number; revealed: boolean; playing: boolean; run: number; volume: number }): void
}

/** Game 1: Movie Trivia Night. Тоглоом public/game1 дотор тусдаа хуудас, төлөвийг нь эндээс дамжуулна. */
export function QuizNight({ state, onAction }: { state: AdminState | null; onAction?: (body: object) => void }) {
  return <section className="quiz">{state?.screen.mode === 'game1' && <Game state={state} onAction={onAction} />}</section>
}

function Game({ state: { screen, sound }, onAction }: { state: AdminState; onAction?: (body: object) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [game, setGame] = useState<GameWindow | null>(null)
  const { quizStep, quizRevealed, quizPlaying, quizRun } = screen

  const latest = useRef(onAction)
  useEffect(() => {
    latest.current = onAction
  })
  useEffect(() => {
    const el = frame.current!
    const connect = () => {
      const next = el.contentWindow as GameWindow
      next.setup({ rounds: QUIZ_ROUNDS, act: (body) => latest.current?.(body), muted: !latest.current })
      setGame(next)
    }
    el.addEventListener('ready', connect)
    return () => el.removeEventListener('ready', connect)
  }, [])
  useEffect(() => {
    game?.show({ step: quizStep, revealed: quizRevealed, playing: quizPlaying, run: quizRun, volume: sound.volume })
  }, [game, quizStep, quizRevealed, quizPlaying, quizRun, sound.volume])

  useKeydown((event) => {
    if (!onAction || event.metaKey || event.ctrlKey || event.altKey) return
    const goTo = (step: number) => {
      if (step >= 0 && step < QUIZ_STEPS.length && step !== quizStep) onAction({ quizStep: step })
    }
    const isQuestion = Boolean(QUIZ_STEPS[quizStep]?.item)
    if (event.code === 'ArrowRight' || event.code === 'PageDown') goTo(quizStep + 1)
    if (event.code === 'ArrowLeft' || event.code === 'PageUp') goTo(quizStep - 1)
    if (event.code === 'KeyH') goTo(0)
    if (event.code === 'KeyR' && isQuestion) onAction({ quizRevealed: !quizRevealed })
    if (event.code === 'Space') {
      event.preventDefault()
      if (isQuestion) onAction({ quizPlaying: !quizPlaying })
      else goTo(quizStep + 1)
    }
  })

  return <iframe ref={frame} src="/game1/index.html" title="Movie Trivia Night" data-ready={game ? '' : undefined} />
}
