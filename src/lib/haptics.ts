import { useEffect } from 'react'
import { WebHaptics } from 'web-haptics'

// Сангийн “selection”, “light” нь Android дээр 2-6 мс л чичирдэг тул мэдрэгдэхгүй. Богино товшилтод “rigid” (10 мс) ашиглана.
const PRESETS = { tick: 'rigid', flip: 'heavy', success: 'success', error: 'error', attention: 'nudge' } as const

let haptics: WebHaptics | undefined

/** Чичиргээ дэмждэггүй төхөөрөмж дээр юу ч хийхгүй */
export function haptic(kind: keyof typeof PRESETS) {
  haptics ??= new WebHaptics()
  haptics.trigger(PRESETS[kind]).catch(() => {})
}

/** Зочны хуудсанд: нэр, хариулт, ширээ сонгох бүрд товшино */
export function useChoiceHaptics() {
  useEffect(() => {
    const onChange = ({ target }: Event) => {
      if (target instanceof HTMLInputElement && target.type === 'radio') haptic('tick')
    }
    addEventListener('change', onChange)
    return () => removeEventListener('change', onChange)
  }, [])
}
