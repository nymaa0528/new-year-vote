import { randomBytes, randomInt } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { SAVE_SETTING, loadSettings } from './db.js'
import { HttpError, clean, keyOf, readCookie } from './util.js'

const DEFAULT_AGENT = 'Чи энэ ширээний нууц агент. Үүнийг хэнд ч бүү хэлээрэй!'
const DEFAULT_GREETING = 'Шинэ оны мэнд хүргэе! Сайхан амарч, хөгжилдөөрэй.'

export const lotterySettings = (setting) => ({
  tables: Number(setting('lottery_tables', '5')),
  agentText: setting('lottery_agent', DEFAULT_AGENT),
  greeting: setting('lottery_greeting', DEFAULT_GREETING),
})

const ticketByToken = (db, token) =>
  db.get(`SELECT t.*, m.name, EXISTS (SELECT 1 FROM agents a WHERE a.member_id = t.member_id) AS is_agent
    FROM tickets t JOIN members m ON m.id = t.member_id WHERE t.token = ?`, token)

export async function ticketOf(db, req) {
  const token = readCookie(req, 'ticket')
  return token ? ticketByToken(db, token) : undefined
}

export async function ticketView(db, ticket) {
  const { agentText, greeting } = lotterySettings(await loadSettings(db))
  return {
    name: ticket.name,
    number: ticket.number,
    table: ticket.table_no,
    isAgent: Boolean(ticket.is_agent),
    text: ticket.is_agent ? agentText : greeting,
  }
}

export const drawTicket = (db, memberId, wantedTable) =>
  db.transaction(async (tx) => {
    const [members, tickets, agents, settingRows] = await tx.read(
      ['SELECT * FROM members'],
      ['SELECT * FROM tickets'],
      ['SELECT member_id FROM agents WHERE member_id = ?', memberId],
      ["SELECT value FROM settings WHERE key = 'lottery_tables'"],
    )
    const tables = Number(settingRows[0]?.value ?? 5)
    const member = members.find((m) => m.id === memberId)
    if (!member) throw new HttpError(400, 'Нэрээ сонгоно уу.')
    const table = member.table_no || wantedTable
    if (!(Number.isInteger(table) && table >= 1 && table <= tables)) throw new HttpError(400, 'Ширээгээ сонгоно уу.')
    if (tickets.some((t) => t.member_id === member.id)) {
      throw new HttpError(409, `${member.name} сугалааны дугаараа авсан байна. Буруу бол зохион байгуулагчид хандана уу.`)
    }
    const used = new Set(tickets.map((t) => t.number))
    const free = members.map((_, i) => i + 1).filter((n) => !used.has(n))
    const number = free[randomInt(free.length)]

    const token = randomBytes(24).toString('hex')
    await tx.run('INSERT INTO tickets (member_id, number, table_no, token) VALUES (?, ?, ?, ?)',
      member.id, number, table, token)
    return { ticket: { name: member.name, number, table_no: table, is_agent: agents.length > 0 }, token }
  })

export async function saveLottery(tx, { members, tables, agentText, greeting }) {
  if (!(Number.isInteger(tables) && tables >= 1 && tables <= 100)) throw new HttpError(400, 'Ширээний тоо 1-100 байна.')
  const list = (Array.isArray(members) ? members : [])
    .map((m) => ({ name: clean(m?.name), table: m?.table ?? null }))
    .filter((m) => m.name)
  const keys = new Set(list.map((m) => keyOf(m.name)))
  if (keys.size !== list.length) throw new HttpError(400, 'Нэг нэр хоёр удаа бичигдсэн байна.')
  if (list.some((m) => m.name.length > 60)) throw new HttpError(400, 'Нэр 60 тэмдэгтээс урт байна.')
  const wrong = list.find((m) => m.table !== null && !(Number.isInteger(m.table) && m.table >= 1 && m.table <= tables))
  if (wrong) throw new HttpError(400, `${wrong.name}-ийн ширээ 1-${tables} хооронд байх ёстой.`)
  const texts = [clean(agentText), clean(greeting)]
  if (texts.some((text) => !text || text.length > 600)) throw new HttpError(400, 'Тайлбар, мэндчилгээг 600 хүртэл тэмдэгтээр бичнэ үү.')

  const existing = await tx.all(
    'SELECT m.id, m.name, m.name_key, t.number, t.table_no AS seat, a.member_id AS agent FROM members m LEFT JOIN tickets t ON t.member_id = m.id LEFT JOIN agents a ON a.member_id = m.id')
  const usedTable = Math.max(0, ...existing.map((m) => m.seat ?? 0))
  if (tables < usedTable) throw new HttpError(409, `${usedTable}-р ширээнд сугалаа авсан хүн байгаа тул ширээг цөөлөх боломжгүй.`)
  const dropped = existing.filter((m) => !keys.has(m.name_key))
  const holder = dropped.find((m) => m.number)
  if (holder) throw new HttpError(409, `${holder.name} сугалаа авсан тул жагсаалтаас хасах боломжгүй.`)
  const agent = dropped.find((m) => m.agent)
  if (agent) throw new HttpError(409, `${agent.name} нууц агент тул жагсаалтаас хасах боломжгүй. Эхлээд “Агент” хэсгээс хасна уу.`)
  const byKey = new Map(existing.map((m) => [m.name_key, m]))
  for (const m of list) {
    const seat = byKey.get(keyOf(m.name))?.seat
    if (seat && m.table !== null && seat !== m.table) {
      throw new HttpError(409, `${m.name} ${seat}-р ширээнд сугалаа авсан тул ширээг нь солих боломжгүй. Эхлээд дугаарыг нь цуцална уу.`)
    }
  }
  await tx.writeAll(
    ...dropped.map((m) => ['DELETE FROM members WHERE id = ?', m.id]),
    ...list.map((m) => [
      'INSERT INTO members (name, name_key, table_no) VALUES (?, ?, ?) ON CONFLICT (name_key) DO UPDATE SET name = excluded.name, table_no = excluded.table_no',
      m.name, keyOf(m.name), m.table,
    ]),
    [SAVE_SETTING, 'lottery_tables', String(tables)],
    [SAVE_SETTING, 'lottery_agent', texts[0]],
    [SAVE_SETTING, 'lottery_greeting', texts[1]],
  )
}

export async function saveTeams(tx, teams) {
  // “Д. Сараа”, “Д.Сараа” хоёрыг нэг хүн гэж үзнэ
  const squash = (value) => keyOf(value).replace(/\s/g, '')
  const members = new Map((await tx.all('SELECT id, name FROM members')).map((m) => [squash(m.name), m]))
  const assignments = new Map()
  const unknown = []
  for (const team of teams) {
    const name = clean(team?.name)
    if (!name || name.length > 40) throw new HttpError(400, 'Багийн нэрийг 40 хүртэл тэмдэгтээр бичнэ үү.')
    for (const person of Array.isArray(team.members) ? team.members : []) {
      const member = members.get(squash(person))
      if (!member) unknown.push(clean(person))
      else if (assignments.has(member.id) && assignments.get(member.id) !== name) {
        throw new HttpError(400, `${member.name} хоёр багт бичигдсэн байна.`)
      } else assignments.set(member.id, name)
    }
  }
  if (unknown.length) throw new HttpError(400, `Хүмүүсийн жагсаалтад байхгүй нэр: ${unknown.join(', ')}. “Сугалаа” хэсэгт нэмнэ үү.`)
  await tx.writeAll(
    ['UPDATE members SET team = NULL'],
    ...[...assignments].map(([id, team]) => ['UPDATE members SET team = ? WHERE id = ?', team, id]),
  )
}

/** Гишүүд, баг, ширээ, сугалааны тохиргоог файлд бичнэ. Vercel дээр rosterPath байхгүй. */
export async function writeRoster(db, rosterPath) {
  if (!rosterPath) return
  const members = await db.all('SELECT name, table_no AS "table", team FROM members ORDER BY id')
  const roster = { ...lotterySettings(await loadSettings(db)), members: members.map((m) => ({ name: m.name, table: m.table, team: m.team })) }
  writeFileSync(rosterPath, JSON.stringify(roster, null, 2) + '\n')
}

/** Файл байвал түүнээс оруулна, байхгүй бол одоогийн өгөгдлөөс үүсгэнэ */
export async function importRoster(db, rosterPath) {
  if (!existsSync(rosterPath)) return writeRoster(db, rosterPath)
  const roster = JSON.parse(readFileSync(rosterPath, 'utf8'))
  if (!Array.isArray(roster?.members)) throw new Error('“members” жагсаалт алга.')
  await db.transaction(async (tx) => {
    // Өмнөх хувилбарын файлд imposterText гэж бичигдсэн
    await saveLottery(tx, { ...roster, agentText: roster.agentText ?? roster.imposterText })
    await saveTeams(tx, roster.members.filter((m) => m?.team).map((m) => ({ name: m.team, members: [m.name] })))
  })
}
