export type Result = { id?: number; text: string; image: string | null; team?: string | null; votes: number }

export type Place = 1 | 2 | 3

export type Question = {
  id: number
  title: string
  text: string
  isOpen: boolean
  isPodium: boolean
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
  isAgent: boolean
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

export type Agent = { id: number; name: string; table: number | null; image: string | null }

export type TeamScore = { table: number; name: string; agentPoints: number; scores: number[]; total: number }
export type Scores = { step: number; rounds: string[]; editableRounds: number; teams: TeamScore[] }

export type Dub = {
  videos: { id: number; name: string; url: string }[]
  videoId: number | null
  view: 'menu' | 'video'
  revealed: number[]
  started: boolean
  played: number[]
  playing: boolean
  muted: boolean
  run: number
}

export type StageImage = { id: number; url: string; inSlides: boolean; isFromAgent: boolean; agent: string | null }
export type Backdrop = 'slides' | 'artist' | 'party' | 'nashatech' | 'ball'
export type ScreenMode = 'images' | 'game1' | 'vote' | 'dub' | 'game3' | 'final' | 'hero' | 'draw' | 'scores'

export type AdminState = {
  url: string
  qr: string
  uploads: 'disk' | 'blob'
  lottery: { url: string; qr: string; tables: number; agentText: string; greeting: string; members: Member[] }
  questions: Question[]
  voters: { id: number; name: string; answered: number }[]
  images: StageImage[]
  screen: { mode: ScreenMode; questionId: number | null; backdrop: Backdrop; quizStep: number; quizRevealed: boolean; quizPlaying: boolean; quizRun: number; imageId: number | null }
  draw: Draw
  agents: { list: Agent[]; step: number; lastStep: number }
  scores: Scores
  dub: Dub
  final: { questionId: number | null; started: boolean; revealed: boolean; place: Place | null; playing: boolean }
  camera: { url: string | null; qr: string | null; connected: boolean; showing: boolean }
  music: string
  agentMusic: string
  sound: { volume: number; tests: number; stage: 'ready' | 'locked' | 'closed' }
}

export type PersonChoice = { id: number; name: string; table?: number | null }
export type PendingQuestion = { id: number; text: string; options: { id: number; text: string; isOwnTeam: boolean }[] }
export type VoterState =
  | { name: null; members: PersonChoice[] }
  | { name: string; answered: number; pending: PendingQuestion[] }

export type Ticket = { name: string; number: number; table: number; isAgent: boolean; text: string }
export type LotteryState = { ticket: Ticket } | { ticket: null; owner: string | null; members: PersonChoice[]; tables: number }
