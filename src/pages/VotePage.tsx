import { type FormEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useConfirm } from '../components/ConfirmDialog'
import { useConfirmPerson } from '../components/ConfirmPerson'
import { GuestHome } from '../components/GuestHome'
import { NamePicker } from '../components/NamePicker'
import { Page } from '../components/Page'
import { ApiError, api, messageOf, statusOf } from '../lib/api'
import { haptic, useChoiceHaptics } from '../lib/haptics'
import { usePolling, useTitle } from '../lib/hooks'
import type { PendingQuestion, PersonChoice, VoterState } from '../lib/types'

const keyOf = (state: VoterState) =>
  state.name === null ? 'join' : state.pending.length ? JSON.stringify(state.pending[0]) : `done${state.answered}`

export function VotePage() {
  useTitle('Шинэ жилийн санал хураалт')
  useChoiceHaptics()
  // key өөрчлөгдөөгүй бол хуучин төлөвөө хадгална: бичиж буй хариулт арчигдахгүй
  const [shown, setShown] = useState<{ key: string; round: number; state: VoterState } | null>(null)
  const [error, setError] = useState('')
  const round = useRef(0)

  const show = useCallback((state: VoterState) => {
    setShown((current) => {
      const key = keyOf(state)
      return current?.key === key && current.round === round.current ? current : { key, round: round.current, state }
    })
  }, [])
  const refresh = useCallback(async () => {
    try {
      show(await api<VoterState>('GET', '/me'))
    } catch (e) {
      setError(messageOf(e))
    }
  }, [show])
  usePolling(refresh, 4000, { pauseWhenHidden: true })

  const startOver = useCallback(() => {
    round.current++
    refresh()
  }, [refresh])

  const viewKey = shown && `${shown.round}:${shown.key}`
  useLayoutEffect(() => void scrollTo(0, 0), [viewKey])

  const state = shown?.state
  // Хүлээж байхад нь асуулт нээгдвэл анхаарлыг нь татна
  const isWaiting = Boolean(state?.name && !state.pending.length)
  const wasWaiting = useRef(false)
  useEffect(() => {
    if (wasWaiting.current && !isWaiting) haptic('attention')
    wasWaiting.current = isWaiting
  }, [isWaiting])

  const formProps = { onDone: show, onStale: startOver }
  return (
    <Page className="vote" view={state?.name ? 'vote' : state ? 'join' : undefined}>
      <main>
        <img className="logo" src="/logo-light.png" alt="Nasha Tech" />
        <div id="app" key={viewKey}>
          {!state ? error && <p className="error">{error}</p>
            : state.name === null ? <JoinView members={state.members} {...formProps} />
            : state.pending.length ? <QuestionView name={state.name} question={state.pending[0]} {...formProps} />
            : <GuestHome name={state.name} answered={state.answered} />}
        </div>
      </main>
    </Page>
  )
}

type FormProps = { onDone: (state: VoterState) => void; onStale: () => void }

function GuestForm({ button, onSubmit, onDone, onStale, children }: FormProps & {
  button: string
  onSubmit: (data: FormData) => Promise<VoterState | null>
  children: ReactNode
}) {
  const [error, setError] = useState('')
  const [isSending, setIsSending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setIsSending(true)
    try {
      const state = await onSubmit(new FormData(event.currentTarget))
      if (state) {
        haptic('success')
        onDone(state)
      }
    } catch (e) {
      haptic('error')
      setError(messageOf(e))
      // Хаагдсан эсвэл аль хэдийн хариулсан асуулт бол дараагийнх руу шилжинэ
      if ([401, 404, 409].includes(statusOf(e) ?? 0)) setTimeout(onStale, 2000)
    } finally {
      setIsSending(false)
    }
  }
  return (
    <form noValidate onSubmit={submit}>
      {children}
      <div className="submit-bar">
        <p className="error" role="alert">{error}</p>
        <button className="primary" disabled={isSending}>{button}</button>
      </div>
    </form>
  )
}

function JoinView({ members, ...form }: FormProps & { members: PersonChoice[] }) {
  const { ask, dialog } = useConfirmPerson()
  return (
    <>
      <h1>Шинэ жилийн санал хураалт</h1>
      <GuestForm {...form} button="Үргэлжлүүлэх" onSubmit={async (data) => {
        if (!members.length) return api('POST', '/join', { name: data.get('name') })
        const member = members.find((m) => m.id === Number(data.get('member')))
        if (!member) throw new ApiError('Нэрээ сонгоно уу.')
        return (await ask({ name: member.name })) ? api('POST', '/join', { memberId: member.id }) : null
      }}>
        {dialog}
        {members.length
          ? <NamePicker members={members} />
          : <label className="field">Таны нэр<input name="name" maxLength={50} autoComplete="name" /></label>}
        <p className="who">Асуулт бүрт нэг удаа санал өгнө. Өгсөн саналаа өөрчлөх боломжгүй.</p>
        <img className="logo-big" src="/logo-light.png" alt="Nasha Tech" />
      </GuestForm>
    </>
  )
}

function QuestionView({ name, question, ...form }: FormProps & { name: string; question: PendingQuestion }) {
  const { ask, dialog } = useConfirm()
  return (
    <>
      <p className="voter-name">{name}</p>
      <h1>{question.text}</h1>
      <GuestForm {...form} button="Санал өгөх" onSubmit={async (data) => {
        const option = question.options.find((o) => o.id === Number(data.get('option')))
        const text = String(data.get('text') ?? '').trim()
        const choice = option?.text ?? text
        if (!choice) throw new ApiError(question.options.length ? 'Хариултаа сонгоно уу.' : 'Хариултаа бичнэ үү.')
        const isConfirmed = await ask({
          lead: 'Таны сонголт',
          title: choice,
          warning: 'Өгсөн саналаа өөрчлөх боломжгүй.',
          yes: 'Тийм, санал өгөх',
          no: 'Үгүй, буцах',
        })
        return isConfirmed ? api('POST', '/vote', { questionId: question.id, optionId: option?.id, text }) : null
      }}>
        {dialog}
        {question.options.length ? (
          <fieldset className="choices" aria-label={question.text}>
            {question.options.map((o) => (
              <label key={o.id} className="choice">
                <input type="radio" name="option" value={o.id} disabled={o.isOwnTeam} />
                <span className="ball" />
                <span>{o.text}</span>
                {o.isOwnTeam && <span className="own-team">Өөрийн баг</span>}
              </label>
            ))}
          </fieldset>
        ) : <label className="field">Таны хариулт<textarea name="text" rows={3} maxLength={200} /></label>}
      </GuestForm>
    </>
  )
}
