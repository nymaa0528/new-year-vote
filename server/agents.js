import { isImage } from './questions.js'
import { HttpError } from './util.js'

const MAX_POINTS = 99_999

/** Агентыг үдэшлэгээс өмнө удирдлагаас сонгоно. Ширээ хуваарилаагүй бол сугалаа авахдаа сонгосон ширээ нь гарна. */
export const AGENTS_QUERY = `SELECT m.id, m.name, COALESCE(t.table_no, m.table_no) AS "table", a.points, a.image
  FROM agents a JOIN members m ON m.id = a.member_id LEFT JOIN tickets t ON t.member_id = m.id
  ORDER BY "table" IS NULL, "table", m.id`

/** 0: асуулт, 1..n: агент бүр, n+1: бүгд хамт. Ганц агенттай бол хамтын дэлгэц хэрэггүй. */
export const lastAgentStep = (count) => (count > 1 ? count + 1 : count)

export const agentState = (agents, setting) => ({
  list: agents,
  step: Math.min(Number(setting('agent_step', '0')), lastAgentStep(agents.length)),
  lastStep: lastAgentStep(agents.length),
})

/** Жагсаалтыг бүхэлд нь солиод, хэрэггүй болсон зургуудын нэрийг буцаана */
export async function saveAgents(tx, body) {
  const sent = Array.isArray(body?.agents) ? body.agents : []
  if (sent.some((a) => !Number.isInteger(a?.points) || a.points < 0 || a.points > MAX_POINTS)) {
    throw new HttpError(400, `Оноо 0-${MAX_POINTS} хооронд бүхэл тоо байна.`)
  }
  const known = new Set((await tx.all('SELECT id FROM members')).map((m) => m.id))
  if (sent.some((a) => !known.has(a.id))) throw new HttpError(400, 'Нэрсийн жагсаалтад байхгүй хүн байна.')
  if (new Set(sent.map((a) => a.id)).size !== sent.length) throw new HttpError(400, 'Нэг агент хоёр удаа сонгогдсон байна.')

  const agents = sent.map((a) => ({ ...a, image: isImage(a.image) ? a.image : null }))
  const before = await tx.all('SELECT image FROM agents')
  await tx.writeAll(
    ['DELETE FROM agents'],
    ...agents.map((a) => ['INSERT INTO agents (member_id, points, image) VALUES (?, ?, ?)', a.id, a.points, a.image]),
  )
  const kept = new Set(agents.map((a) => a.image))
  return before.map((a) => a.image).filter((image) => !kept.has(image))
}
