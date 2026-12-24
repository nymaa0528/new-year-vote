import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'

type Content = { lead: string; title: string; detail?: ReactNode; warning: string; yes: string; no: string }
type Question = Content & { answer: (isConfirmed: boolean) => void }

/** Буцаах боломжгүй үйлдлийг илгээхийн өмнө асууна. `ask` нь хариу иртэл хүлээнэ. */
export function useConfirm() {
  const [question, setQuestion] = useState<Question | null>(null)
  const ask = useCallback((content: Content) => new Promise<boolean>((resolve) => {
    setQuestion({
      ...content,
      answer: (isConfirmed) => {
        setQuestion(null)
        resolve(isConfirmed)
      },
    })
  }), [])
  return { ask, dialog: question && <ConfirmDialog {...question} /> }
}

function ConfirmDialog({ lead, title, detail, warning, yes, no, answer }: Question) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby="confirm-title" onCancel={(event) => {
      event.preventDefault()
      answer(false)
    }}>
      <p className="muted">{lead}</p>
      <h2 id="confirm-title">{title}</h2>
      {detail}
      <p className="muted">{warning}</p>
      <button type="button" className="primary" onClick={() => answer(true)}>{yes}</button>
      <button type="button" className="plain" onClick={() => answer(false)}>{no}</button>
    </dialog>
  )
}
