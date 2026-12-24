import { MEDIA_FILE } from '../shared/media.js'
import { HttpError, clean, keyOf } from './util.js'

export const isImage = (file) => typeof file === 'string' && MEDIA_FILE.test(file) && /\.(jpg|png|gif|webp)$/.test(file)

export function parseQuestion(body) {
  const text = clean(body?.text)
  if (!text) throw new HttpError(400, 'Асуултаа бичнэ үү.')
  if (text.length > 200) throw new HttpError(400, 'Асуулт 200 тэмдэгтээс урт байна.')
  const title = clean(body.title)
  if (title.length > 80) throw new HttpError(400, 'Шагналын нэр 80 тэмдэгтээс урт байна.')
  const options = (Array.isArray(body.options) ? body.options : [])
    .map((o) => ({ id: Number(o?.id) || null, text: clean(o?.text), image: isImage(o?.image) ? o.image : null, team: clean(o?.team).slice(0, 40) || null }))
    .filter((o) => o.text)
  if (options.length === 1) throw new HttpError(400, 'Дор хаяж 2 хариулт бичнэ үү.')
  if (options.some((o) => o.text.length > 100)) throw new HttpError(400, 'Хариулт 100 тэмдэгтээс урт байна.')
  if (new Set(options.map((o) => keyOf(o.text))).size !== options.length) throw new HttpError(400, 'Ижил хариулт давхардсан байна.')
  return { title, text, options, isPodium: body.isPodium ? 1 : 0 }
}

export async function findQuestion(db, id) {
  const question = await db.get('SELECT * FROM questions WHERE id = ?', Number(id) || 0)
  if (!question) throw new HttpError(404, 'Асуулт олдсонгүй.')
  return question
}

export const optionsOf = (db, questionId) =>
  db.all('SELECT id, text, image, team FROM options WHERE question_id = ? ORDER BY id', questionId)

export const insertOptions = (questionId, options) =>
  options.map((o) => ['INSERT INTO options (question_id, text, image, team) VALUES (?, ?, ?, ?)', questionId, o.text, o.image, o.team])

export const RESULT_QUERIES = [
  ['SELECT * FROM questions ORDER BY id'],
  ['SELECT id, question_id, text, image, team FROM options ORDER BY id'],
  ['SELECT option_id, COUNT(*) AS votes FROM answers WHERE option_id IS NOT NULL GROUP BY option_id'],
  ['SELECT question_id, text FROM answers WHERE option_id IS NULL ORDER BY rowid'],
]

export function questionsWithResults([questions, options, counts, freeAnswers]) {
  const votes = new Map(counts.map((c) => [c.option_id, c.votes]))
  return questions.map((q) => {
    const own = options.filter((o) => o.question_id === q.id)
    const results = own.length
      ? own.map((o) => ({ id: o.id, text: o.text, image: o.image, team: o.team, votes: votes.get(o.id) ?? 0 }))
      : groupFreeAnswers(freeAnswers.filter((a) => a.question_id === q.id))
    return {
      id: q.id,
      title: q.title || '',
      text: q.text,
      isOpen: Boolean(q.is_open),
      isPodium: Boolean(q.is_podium),
      isFreeText: own.length === 0,
      total: results.reduce((sum, r) => sum + r.votes, 0),
      results,
    }
  })
}

function groupFreeAnswers(answers) {
  const groups = new Map()
  for (const { text } of answers) {
    const group = groups.get(keyOf(text)) ?? { text, image: null, votes: 0 }
    group.votes++
    groups.set(keyOf(text), group)
  }
  return [...groups.values()].sort((a, b) => b.votes - a.votes)
}
