import { SAVE_SETTING, settingsFrom } from './db.js'
import { lotterySettings } from './lottery.js'
import { HttpError, clean } from './util.js'

const MAX_SCORE = 99_999
const MAX_ROUNDS = 10
const DEFAULT_ROUNDS = ['Game 1', 'Game 2', 'Game 3'].map((name) => ({ name, scores: [] }))

const AGENT_ROUND = 'Нууц агент'

/** Ширээ бүр нэг баг. scores[i] нь i + 1-р ширээнийх. */
export function scoreState(setting) {
  const { tables } = lotterySettings(setting)
  const { names, rounds: played, agents = [] } = JSON.parse(setting('scoreboard') || JSON.stringify({ names: [], rounds: DEFAULT_ROUNDS }))
  // Агентын оноо үргэлж хамгийн сүүлийн үе болно, хэн ч оноо аваагүй бол тайзан дээр хоосон үе гаргахгүй
  const rounds = agents.some(Boolean) ? [...played, { name: AGENT_ROUND, scores: agents }] : played
  return {
    // Тайзан дээр хэдэн үе гарсан: 0 бол зөвхөн багууд
    step: Math.min(Number(setting('score_step', '0')), rounds.length),
    rounds: rounds.map((r) => r.name),
    editableRounds: played.length,
    teams: Array.from({ length: tables }, (_, i) => {
      const scores = rounds.map((r) => r.scores[i] ?? 0)
      return { table: i + 1, name: names[i] ?? '', agentPoints: agents[i] ?? 0, scores, total: scores.reduce((sum, n) => sum + n, 0) }
    }),
  }
}

export async function saveScores(tx, body) {
  const { tables } = lotterySettings(settingsFrom(await tx.all('SELECT * FROM settings')))
  const names = (Array.isArray(body?.names) ? body.names : []).map(clean)
  const rounds = (Array.isArray(body?.rounds) ? body.rounds : []).map((r) => ({ name: clean(r?.name), scores: r?.scores }))
  const agents = body?.agents
  const lists = [agents, ...rounds.map((r) => r.scores)]
  if (names.length !== tables || lists.some((list) => !Array.isArray(list) || list.length !== tables)) {
    throw new HttpError(409, 'Ширээний тоо өөрчлөгдсөн байна. Хуудсаа дахин ачаална уу.')
  }
  if (names.some((name) => name.length > 40)) throw new HttpError(400, 'Багийн нэр 40 тэмдэгтээс урт байна.')
  if (!rounds.length || rounds.length > MAX_ROUNDS) throw new HttpError(400, `Үе 1-${MAX_ROUNDS} байна.`)
  if (rounds.some((r) => !r.name || r.name.length > 30)) throw new HttpError(400, 'Үе бүрийн нэрийг 30 хүртэл тэмдэгтээр бичнэ үү.')
  if (lists.some((list) => list.some((n) => !Number.isInteger(n) || Math.abs(n) > MAX_SCORE))) {
    throw new HttpError(400, `Оноо -${MAX_SCORE}-аас ${MAX_SCORE} хүртэл бүхэл тоо байна.`)
  }
  await tx.run(SAVE_SETTING, 'scoreboard', JSON.stringify({ names, rounds, agents }))
}
