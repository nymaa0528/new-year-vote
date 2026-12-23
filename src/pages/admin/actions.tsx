import { type ReactNode, createContext, use, useEffect, useState } from 'react'
import type { AdminState } from '../../lib/types'

export type Act = (method: string, path: string, body?: unknown) => Promise<boolean>
export type Admin = { state: AdminState; act: Act; refresh: () => Promise<void>; showError: (message: string) => void }

export const AdminContext = createContext<Admin | null>(null)
export const useAdmin = () => use(AdminContext)!

type ButtonProps = { className?: string; onClick: () => unknown; disabled?: boolean; children: ReactNode }

export function TextButton({ className = '', ...props }: ButtonProps) {
  return <button type="button" className={`plain ${className}`} {...props} />
}

export function DeleteButton({ confirmText, path, children = 'Хасах' }: { confirmText: string; path: string; children?: ReactNode }) {
  const { act } = useAdmin()
  return <TextButton className="danger" onClick={() => confirm(confirmText) && act('DELETE', path)}>{children}</TextButton>
}

/** Хариу иртэл товчийг түгжинэ: хоёр дарахад асуулт алгасахгүй */
export function StageButton({ onClick, disabled, ...props }: ButtonProps) {
  const [isBusy, setIsBusy] = useState(false)
  async function press() {
    setIsBusy(true)
    await onClick()
    setIsBusy(false)
  }
  return <button type="button" {...props} disabled={disabled || isBusy} onClick={press} />
}

const DOUBLE_TAP_MS = 400
const ARMED_MS = 3000

/** Буцаах боломжгүй үйлдэлд: эхний даралт асууж, хоёр дахь нь ажиллуулна. Санамсаргүй давхар даралт тооцогдохгүй. */
export function ConfirmButton({ className = '', onClick, disabled, children }: ButtonProps) {
  const [armedAt, setArmedAt] = useState<number | null>(null)
  const isArmed = armedAt !== null && !disabled
  useEffect(() => {
    if (armedAt === null) return
    if (disabled) return setArmedAt(null)
    const timer = setTimeout(() => setArmedAt(null), ARMED_MS)
    return () => clearTimeout(timer)
  }, [armedAt, disabled])

  function press() {
    if (armedAt === null) return setArmedAt(performance.now())
    if (performance.now() - armedAt < DOUBLE_TAP_MS) return
    setArmedAt(null)
    return onClick()
  }
  return (
    <StageButton className={`confirm ${isArmed ? 'armed' : ''} ${className}`} disabled={disabled} onClick={press}>
      <span className="confirm-label">{children}</span>
      <span className="confirm-ask">Дахин дарж батална уу</span>
    </StageButton>
  )
}
