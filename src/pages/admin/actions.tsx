import { type ReactNode, createContext, use, useState } from 'react'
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
