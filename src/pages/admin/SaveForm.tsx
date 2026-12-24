import { type FormEvent, type ReactNode, useState } from 'react'
import { messageOf } from '../../lib/api'
import { useAdmin } from './actions'

type Props = { className: string; onSave: () => Promise<unknown>; onSaved: () => void; isDirty?: boolean; children: ReactNode }

/** Хадгалсны дараа шинэ төлөв ирсэн хойно л ноорогийг арилгана */
export function SaveForm({ className, onSave, onSaved, isDirty, children }: Props) {
  const { refresh } = useAdmin()
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setStatus('saving')
    try {
      await onSave()
      await refresh()
      onSaved()
      setStatus('saved')
    } catch (e) {
      setError(messageOf(e))
      setStatus('idle')
    }
  }
  return (
    <form className={className} onSubmit={submit} onInput={() => setStatus('idle')}>
      {children}
      <p className="error" role="alert">{error}</p>
      <div className="row">
        <button className="primary" disabled={status === 'saving'}>Хадгалах</button>
        <span className="muted" role="status">{isDirty ? 'Хадгалаагүй өөрчлөлт байна.' : status === 'saved' && 'Хадгаллаа.'}</span>
      </div>
    </form>
  )
}
