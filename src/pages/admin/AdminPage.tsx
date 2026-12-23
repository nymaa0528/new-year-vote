import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { Page } from '../../components/Page'
import { api, messageOf, statusOf } from '../../lib/api'
import { useAdminState, useTitle } from '../../lib/hooks'
import { type Act, AdminContext } from './actions'
import { AgentsTab } from './AgentsTab'
import { ControlTab } from './ControlTab'
import { GuestsTab } from './GuestsTab'
import { LotteryTab } from './LotteryTab'
import { MediaTab } from './MediaTab'
import { QuestionsTab } from './QuestionsTab'
import { ScoresTab } from './ScoresTab'

const TABS = [
  { id: 'control', label: 'Удирдах', Tab: ControlTab },
  { id: 'questions', label: 'Асуулт', Tab: QuestionsTab },
  { id: 'agents', label: 'Агент', Tab: AgentsTab },
  { id: 'scores', label: 'Оноо', Tab: ScoresTab },
  { id: 'media', label: 'Медиа', Tab: MediaTab },
  { id: 'guests', label: 'Зочид', Tab: GuestsTab },
  { id: 'lottery', label: 'Сугалаа', Tab: LotteryTab },
]

export default function AdminPage() {
  useTitle('Удирдлага: санал хураалт')
  const [access, setAccess] = useState<'unknown' | 'denied' | 'granted'>('unknown')
  const [toast, setToast] = useState('')
  const tab = useHashTab()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [menuOpen])

  const { state, refresh } = useAdminState(3000, (error) => {
    if (statusOf(error) === 401) setAccess('denied')
    else setToast(messageOf(error))
  })
  useEffect(() => {
    if (state) setAccess('granted')
  }, [state])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 8000)
    return () => clearTimeout(timer)
  }, [toast])

  const act: Act = useCallback(async (method, path, body) => {
    try {
      await api(method, path, body)
      await refresh()
      return true
    } catch (e) {
      setToast(messageOf(e))
      return false
    }
  }, [refresh])

  async function onLogin() {
    await refresh()
    setAccess('granted')
  }

  return (
    <Page className="admin-page">
      {access === 'denied' && <LoginForm onLogin={onLogin} />}
      {state && (
        <div className="admin" hidden={access === 'denied'}>
          <header className="admin-head">
            <button className="menu-toggle" aria-label="Цэс" aria-expanded={menuOpen} aria-controls="admin-menu" onClick={() => setMenuOpen(true)}>
              <span /><span /><span />
            </button>
            <img className="logo" src="/logo-light.png" alt="Nasha Tech" />
            <h1>Шинэ жилийн санал хураалт</h1>
          </header>
          <nav className="tabs" id="admin-menu" data-open={menuOpen || undefined}>
            {TABS.map(({ id, label }) => <a key={id} href={`#${id}`} aria-current={id === tab ? 'page' : undefined} onClick={() => setMenuOpen(false)}>{label}</a>)}
          </nav>
          {menuOpen && <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />}
          <main className="admin-main">
            <AdminContext value={{ state, act, refresh, showError: setToast }}>
              {/* Хуудас солиход бичиж байсан зүйл арчигдахгүйн тулд бүгдийг үлдээж, нууна */}
              {TABS.map(({ id, Tab }) => <div key={id} hidden={id !== tab}><Tab /></div>)}
            </AdminContext>
          </main>
        </div>
      )}
      <p className="error toast" role="alert">{toast}</p>
    </Page>
  )
}

function useHashTab() {
  const read = () => TABS.find((t) => t.id === location.hash.slice(1))?.id ?? 'control'
  const [tab, setTab] = useState(read)
  const previous = useRef(tab)
  useEffect(() => {
    const onChange = () => setTab(read())
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  useEffect(() => {
    if (previous.current !== tab) scrollTo(0, 0)
    previous.current = tab
  }, [tab])
  return tab
}

function LoginForm({ onLogin }: { onLogin: () => Promise<void> }) {
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await api('POST', '/admin/login', { password: new FormData(event.currentTarget).get('password') })
      await onLogin()
    } catch (e) {
      setError(messageOf(e))
    }
  }
  return (
    <form className="login" onSubmit={submit}>
      <img className="logo" src="/logo.png" alt="Nasha Tech" />
      <h1>Удирдлага</h1>
      <label>Нууц үг <input type="password" name="password" autoComplete="current-password" /></label>
      <p className="error" role="alert">{error}</p>
      <button className="primary">Нэвтрэх</button>
    </form>
  )
}
