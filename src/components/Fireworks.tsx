import { useEffect, useRef } from 'react'
import { fireworks } from '../lib/fireworks'

export function Fireworks({ active, colors, className }: { active: boolean; colors?: string[]; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!active) return
    const show = fireworks(canvas.current!, colors)
    show.start()
    return () => show.stop()
  }, [active, colors])
  return <canvas ref={canvas} className={className} aria-hidden="true" />
}
