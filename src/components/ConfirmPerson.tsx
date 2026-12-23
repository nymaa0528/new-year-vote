import { useCallback, useEffect, useRef, useState } from 'react'

type Person = { name: string; table?: number | null }
type Question = Person & { answer: (isConfirmed: boolean) => void }

/** Нэрээ буруу сонговол буцаах боломжгүй тул илгээхийн өмнө асууна. `ask` нь хариу иртэл хүлээнэ. */
export function useConfirmPerson() {
  const [question, setQuestion] = useState<Question | null>(null)
  const ask = useCallback((person: Person) => new Promise<boolean>((resolve) => {
    setQuestion({
      ...person,
      answer: (isConfirmed) => {
        setQuestion(null)
        resolve(isConfirmed)
      },
    })
  }), [])
  return { ask, dialog: question && <ConfirmPerson {...question} /> }
}

function ConfirmPerson({ name, table, answer }: Question) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog ref={dialog} className="confirm-person" aria-labelledby="confirm-name" onCancel={(event) => {
      event.preventDefault()
      answer(false)
    }}>
      <p className="muted">Та мөн үү?</p>
      <h2 id="confirm-name">{name}</h2>
      {table && <p className="ticket-table">Таны ширээ <b>{table}</b></p>}
      <p className="muted">Баталсны дараа нэрээ солих боломжгүй.</p>
      <button type="button" className="primary" onClick={() => answer(true)}>Тийм, би мөн</button>
      <button type="button" className="plain" onClick={() => answer(false)}>Үгүй, буцах</button>
    </dialog>
  )
}
