import '@fontsource-variable/montserrat/index.css'
import '@fontsource-variable/onest/index.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/guest.css'
import './styles/admin.css'
import './styles/stage.css'
import './styles/ceremony.css'
import './styles/agents.css'
import './styles/scores.css'
import './styles/lottery.css'
import './styles/wheel.css'
import './styles/dub.css'
import './styles/quiz.css'
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { VotePage } from './pages/VotePage'

const LotteryPage = lazy(() => import('./pages/LotteryPage'))
const AgentPhotosPage = lazy(() => import('./pages/AgentPhotosPage'))
const LotteryScreenPage = lazy(() => import('./pages/LotteryScreenPage'))
const ScreenPage = lazy(() => import('./pages/screen/ScreenPage'))
const AdminPage = lazy(() => import('./pages/admin/AdminPage'))
const CameraPage = lazy(() => import('./pages/CameraPage'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense>
        <Routes>
          <Route path="/vote" element={<VotePage />} />
          <Route path="/lottery" element={<LotteryPage />} />
          <Route path="/photos" element={<AgentPhotosPage />} />
          <Route path="/lottery-screen" element={<LotteryScreenPage />} />
          <Route path="/screen" element={<ScreenPage />} />
          <Route path="/camera" element={<CameraPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/vote" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
)
