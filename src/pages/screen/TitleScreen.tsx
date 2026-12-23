import type { ScreenMode } from '../../lib/types'

/** Тусгай удирдлагагүй хэсгүүд: тайзан дээр зөвхөн гарчиг томоор харагдана */
export const TITLE_SCREENS: Partial<Record<ScreenMode, string>> = {
  game1: 'Game 1',
  game3: 'Game 3',
  hero: 'Багийн нууц баатар хэн байсан бэ?',
}

export function TitleScreen({ mode }: { mode?: ScreenMode }) {
  const title = mode && TITLE_SCREENS[mode]
  return (
    <section className="title-screen">
      {title && <h1 key={mode}>{title}</h1>}
    </section>
  )
}
