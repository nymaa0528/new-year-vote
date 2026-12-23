export type Result = { text: string; image: string | null; team?: string | null; votes: number }

export type Question = {
  id: number
  title: string
  text: string
  isOpen: boolean
  isFreeText: boolean
  total: number
  results: Result[]
}

export type Member = {
  id: number
  name: string
  assignedTable: number | null
  team: string | null
  number: number | null
  table: number | null
  isImposter: boolean
}

export type Winner = { id: number; number: number; name: string; table: number }
export type Draw = {
  spinMs: number
  removeWinners: boolean
  shuffling: boolean
  shuffled: boolean
  pool: number[]
  current?: Winner & { segments: number[]; ageMs: number }
  winners: Winner[]
}

export type Dub = {
  videos: { id: number; name: string; url: string }[]
  videoId: number | null
  playing: boolean
  muted: boolean
  run: number
}

export type Backdrop = 'slides' | 'artist' | 'party'
export type ScreenMode = 'images' | 'game1' | 'vote' | 'dub' | 'game3' | 'final' | 'hero' | 'draw'

export type AdminState = {
  url: string
  qr: string
  uploads: 'disk' | 'blob'
  lottery: { url: string; qr: string; tables: number; imposterText: string; greeting: string; members: Member[] }
  questions: Question[]
  voters: { id: number; name: string; answered: number }[]
  images: { id: number; url: string }[]
  screen: { mode: ScreenMode; questionId: number | null; backdrop: Backdrop; quizStep: number }
  draw: Draw
  dub: Dub
  final: { questionId: number | null; started: boolean; revealed: boolean; playing: boolean }
  music: string
  sound: { volume: number; tests: number; stage: 'ready' | 'locked' | 'closed' }
}

export type PersonChoice = { id: number; name: string; table?: number | null }
export type PendingQuestion = { id: number; text: string; options: { id: number; text: string; isOwnTeam: boolean }[] }
export type VoterState =
  | { name: null; members: PersonChoice[] }
  | { name: string; answered: number; pending: PendingQuestion[] }

export type Ticket = { name: string; number: number; table: number; isImposter: boolean; text: string }
export type LotteryState = { ticket: Ticket } | { ticket: null; members: PersonChoice[]; tables: number }
