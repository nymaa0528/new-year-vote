import type { CSSProperties, ReactNode } from 'react'

const BALLS = Array.from({ length: 12 }, (_, i) => i)

export function Wreath({ children }: { children: ReactNode }) {
  return (
    <div className="wreath">
      <div className="ring">{BALLS.map((i) => <i key={i} style={{ '--i': i } as CSSProperties} />)}</div>
      {children}
    </div>
  )
}

/** Бөмбөлгийн цагираг дундах тоо, тоо байхгүй бол лого */
export function WreathCount({ count, label }: { count: number; label: string }) {
  return (
    <Wreath>
      <div className="wreath-center">
        {count ? <><b>{count}</b><span>{label}</span></> : <img src="/logo-mark.png" alt="Nasha Tech" />}
      </div>
    </Wreath>
  )
}
