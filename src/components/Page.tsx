import type { ReactNode } from 'react'

type Props = { className: string; view?: string; mode?: string; children: ReactNode }

/** Хуудасны дэвсгэр: чимэглэл нь агуулгын ард тогтмол байрлана */
export function Page({ className, view, mode, children }: Props) {
  return <div className={`page ${className}`} data-view={view} data-mode={mode}>{children}</div>
}
