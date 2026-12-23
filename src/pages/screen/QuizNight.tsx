import type { CSSProperties } from 'react'

type Round = { name: string; lead: string; count: string; points: string; rules: string[] }

/** Game 1: Quiz Night. Текстийг эндээс засна. */
const INTRO = 'Баг бүр нийлж, хамтдаа хариулна. Гурван үеийн оноог нийлүүлээд хамгийн их оноотой баг ялна.'
const ROUNDS: Round[] = [
  {
    name: 'Soundtrack Quiz',
    lead: 'Аль киноны дуу вэ?',
    count: '5 асуулт',
    points: 'Зөв хариулт бүрт 1 оноо',
    rules: [
      'Кино, олон ангит киноны алдартай дууны хэсгийг тоглуулна.',
      'Дууг сонсоод аль кинонийх болохыг багаараа таана.',
      'Багаараа зөвлөлдөөд нэг л хариулт өгнө.',
    ],
  },
  {
    name: 'Тэнэг тайлбар',
    lead: 'Энэ ямар кино вэ?',
    count: '5 асуулт',
    points: 'Зөв хариулт бүрт 1 оноо',
    rules: [
      'Алдартай киноны гол үйл явдлыг санаатайгаар тэнэгээр тайлбарласныг дэлгэц дээр гаргана.',
      'Тайлбарыг уншаад аль кино болохыг багаараа таана.',
      'Багаараа зөвлөлдөөд нэг л хариулт өгнө.',
    ],
  },
  {
    name: 'Fictionary',
    lead: 'Үгийг таа!',
    count: 'Хурдны үе',
    points: 'Хамгийн түрүүнд таасан баг 3 оноо',
    rules: [
      'Баг бүрээс нэг хүн гарч ирээд өгөгдсөн үгийг харна.',
      'Тэр хүн үгийг хэлэлгүйгээр багийнхандаа харуулж ойлгуулна.',
      'Хамгийн түрүүнд зөв таасан баг 3 оноо авна.',
    ],
  },
]

/** Удирдлагад харагдах алхмууд: эхлээд танилцуулга, дараа нь үе бүрийн дүрэм */
export const QUIZ_STEPS = ['Танилцуулга', ...ROUNDS.map((r, i) => `${i + 1}. ${r.name}`)]

export function QuizNight({ step = 0 }: { step?: number }) {
  const index = Math.min(Math.max(step, 0), QUIZ_STEPS.length - 1)
  return (
    <section className="quiz">
      {index === 0 ? <Intro key="intro" /> : <RoundView key={index} number={index} round={ROUNDS[index - 1]} />}
      <ol className="quiz-progress" aria-hidden="true">
        {QUIZ_STEPS.map((label, i) => <li key={label} className={i === index ? 'on' : undefined} />)}
      </ol>
    </section>
  )
}

function Intro() {
  return (
    <div className="quiz-intro">
      <p className="quiz-eyebrow">Game 1</p>
      <h1>Quiz Night</h1>
      <p className="quiz-text">{INTRO}</p>
      <ol className="quiz-rounds">
        {ROUNDS.map((round, i) => (
          <li key={round.name} style={{ '--i': i } as CSSProperties}>
            <b>{i + 1}</b>
            <h2>{round.name}</h2>
            <p>{round.count}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

function RoundView({ number, round }: { number: number; round: Round }) {
  return (
    <div className="quiz-round">
      <header>
        <b className="quiz-number">{number}</b>
        <p className="quiz-eyebrow">{number}-р үе</p>
        <h1>{round.name}</h1>
        <p className="quiz-lead">{round.lead}</p>
        <p className="quiz-chips"><span>{round.count}</span><span className="gold">{round.points}</span></p>
      </header>
      <ol className="quiz-rules">
        {round.rules.map((rule, i) => (
          <li key={rule} style={{ '--i': i } as CSSProperties}><b>{i + 1}</b><span>{rule}</span></li>
        ))}
      </ol>
    </div>
  )
}
