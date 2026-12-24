import type { ScreenMode } from '../../lib/types'

export const TITLE_SCREENS: Partial<Record<ScreenMode, string>> = {
  game3: 'Хэлгүй, дүлий, сохор',
}

export function TitleScreen({ mode }: { mode?: ScreenMode }) {
  const title = mode && TITLE_SCREENS[mode]
  return (
    <section className="title-screen">
      {title && <h1 key={mode}>{title}</h1>}
    </section>
  )
}
