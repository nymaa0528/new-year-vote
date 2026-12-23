import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import type { AdminState } from './types'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title
  }, [title])
}

/** Хуудас нээгдэхэд болон давтамж бүрт дуудна */
export function usePolling(refresh: () => void, ms: number, { pauseWhenHidden = false } = {}) {
  useEffect(() => {
    const tick = () => {
      if (!(pauseWhenHidden && document.hidden)) refresh()
    }
    tick()
    const timer = setInterval(tick, ms)
    if (pauseWhenHidden) document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [refresh, ms, pauseWhenHidden])
}

/** Удирдлагын төлөв. Өөрчлөгдөөгүй бол дахин зурахгүй, хоцорч ирсэн хуучин хариуг хаяна. */
export function useAdminState(ms: number, onError: (error: unknown) => void, path: () => string = () => '/admin/state') {
  const [state, setState] = useState<AdminState | null>(null)
  const last = useRef('')
  const sent = useRef(0)
  const shown = useRef(0)
  const handlers = useRef({ onError, path })
  useEffect(() => {
    handlers.current = { onError, path }
  })

  const refresh = useCallback(async () => {
    const turn = ++sent.current
    try {
      const next = await api<AdminState>('GET', handlers.current.path())
      if (turn < shown.current) return
      shown.current = turn
      const json = JSON.stringify(next)
      if (json === last.current) return
      last.current = json
      setState(next)
    } catch (error) {
      handlers.current.onError(error)
    }
  }, [])
  usePolling(refresh, ms)
  return { state, refresh }
}

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen()
}

export function useKeydown(handler: (event: KeyboardEvent) => void) {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => latest.current(event)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
}

export const isFullscreenKey = (event: KeyboardEvent) => event.code === 'KeyF' && !event.metaKey && !event.ctrlKey

const IDLE_MS = 3000

/** Хулгана хэсэг хугацаанд хөдлөөгүй эсэх */
export function useIdle() {
  const [isIdle, setIsIdle] = useState(false)
  useEffect(() => {
    let timer = setTimeout(() => setIsIdle(true), IDLE_MS)
    const wake = () => {
      setIsIdle(false)
      clearTimeout(timer)
      timer = setTimeout(() => setIsIdle(true), IDLE_MS)
    }
    for (const type of ['pointermove', 'pointerdown']) addEventListener(type, wake)
    return () => {
      clearTimeout(timer)
      for (const type of ['pointermove', 'pointerdown']) removeEventListener(type, wake)
    }
  }, [])
  return isIdle
}
