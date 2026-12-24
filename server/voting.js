import { randomBytes } from 'node:crypto'
import express from 'express'
import { drawTicket, lotterySettings, ticketOf, ticketView } from './lottery.js'
import { loadSettings } from './db.js'
import { findQuestion, optionsOf } from './questions.js'
import { HttpError, clean, keyOf, readCookie, setCookie } from './util.js'

/** Багтай хүн өөрийн багийн хүнд санал өгөхгүй. Баггүй хүн хэнд ч өгнө. */
const isOwnTeam = (voter, option) => Boolean(voter.team && option.team && keyOf(voter.team) === keyOf(option.team))

const voterByToken = (db, token) =>
  db.get('SELECT v.*, m.team FROM voters v LEFT JOIN members m ON m.id = v.member_id WHERE v.token = ?', token)

/** Зочны хуудсууд: санал өгөх, сугалааны дугаар авах */
const MAX_AGENT_PHOTOS = 200 // нэг агент дискийг дүүргэхээс сэргийлнэ

export function guestRoutes(db, storage) {
  const router = express.Router()
  const voterOf = async (req) => {
    const token = readCookie(req, 'voter')
    return token ? voterByToken(db, token) : undefined
  }

  const voterState = async (voter) => {
    const [questions, options, [{ n: answered }]] = await db.read(
      [`SELECT id, text FROM questions
        WHERE is_open = 1 AND id NOT IN (SELECT question_id FROM answers WHERE voter_id = ?) ORDER BY id`, voter.id],
      ['SELECT id, question_id, text, team FROM options ORDER BY id'],
      ['SELECT COUNT(*) AS n FROM answers WHERE voter_id = ?', voter.id],
    )
    const pending = questions
      .map((q) => ({
        id: q.id,
        text: q.text,
        options: options.filter((o) => o.question_id === q.id).map((o) => ({ id: o.id, text: o.text, isOwnTeam: isOwnTeam(voter, o) })),
      }))
      // Бүх хариулт нь өөрийн багийнх бол санал өгөх боломжгүй тул алгасна
      .filter((q) => !q.options.length || q.options.some((o) => !o.isOwnTeam))
    return { name: voter.name, answered, pending }
  }

  /** Шинэ санал өгөгч бүртгэнэ. Нэр өөр утаснаас бүртгэгдсэн бол null. */
  const addVoter = async (req, res, name, memberId) => {
    const token = randomBytes(24).toString('hex')
    const { changes } = await db.run(
      'INSERT OR IGNORE INTO voters (name, name_key, token, member_id) VALUES (?, ?, ?, ?)', name, keyOf(name), token, memberId)
    if (!changes) return null
    setCookie(req, res, 'voter', token)
    return voterByToken(db, token)
  }

  router.get('/me', async (req, res) => {
    let voter = await voterOf(req)
    const ticket = await ticketOf(db, req)
    // Өмнө нь нэг утсаар өөр нэрээр санал, сугалаанд бүртгүүлж болдог байсан. Санал өгөөгүй бол сугалааны нэр рүү шилжүүлнэ.
    if (voter?.member_id && ticket && voter.member_id !== ticket.member_id) {
      const { changes } = await db.run(
        `DELETE FROM voters WHERE id = ? AND id NOT IN (SELECT voter_id FROM answers)
         AND NOT EXISTS (SELECT 1 FROM voters WHERE member_id = ? OR name_key = ?)`,
        voter.id, ticket.member_id, keyOf(ticket.name))
      if (changes) voter = undefined
    }
    // Энэ утсаар сугалаа авсан бол тэр нэрээр шууд нэвтэрнэ, дахин нэр сонгуулахгүй
    if (!voter && ticket) voter = await addVoter(req, res, ticket.name, ticket.member_id)
    if (voter) return res.json(await voterState(voter))
    const members = await db.all(
      'SELECT id, name FROM members WHERE id NOT IN (SELECT member_id FROM voters WHERE member_id IS NOT NULL) ORDER BY id')
    res.json({ name: null, members })
  })

  router.post('/join', async (req, res) => {
    const existing = await voterOf(req)
    if (existing) return res.json(await voterState(existing))
    const hasMembers = Boolean(await db.get('SELECT 1 FROM members LIMIT 1'))
    const member = hasMembers && (await db.get('SELECT * FROM members WHERE id = ?', Number(req.body?.memberId) || 0))
    if (hasMembers && !member) throw new HttpError(400, 'Нэрээ сонгоно уу.')
    // Нэг утас нэг хүнийх: сугалаа, санал хоёр өөр нэрээр бүртгэгдэхгүй
    const ticket = member && (await ticketOf(db, req))
    if (ticket && ticket.member_id !== member.id) {
      throw new HttpError(409, `Энэ утсаар ${ticket.name} нэрээр сугалаа авсан тул өөр нэрээр орох боломжгүй. Буруу бол зохион байгуулагчид хандана уу.`)
    }
    const name = member ? member.name : clean(req.body?.name)
    if (name.length < 2) throw new HttpError(400, 'Нэрээ бичнэ үү.')
    if (name.length > 50) throw new HttpError(400, 'Нэр 50 тэмдэгтээс урт байна.')
    const voter = await addVoter(req, res, name, member ? member.id : null)
    if (!voter) {
      throw new HttpError(409, member
        ? `${name} нэрээр өөр утаснаас бүртгүүлсэн байна. Буруу бол зохион байгуулагчид хандана уу.`
        : `“${name}” нэр бүртгэгдсэн байна. Овгийнхоо эхний үсгийг нэмж бичнэ үү.`)
    }
    res.json(await voterState(voter))
  })

  router.post('/vote', async (req, res) => {
    const voter = await voterOf(req)
    if (!voter) throw new HttpError(401, 'Эхлээд нэрээ бичнэ үү.')
    const question = await findQuestion(db, req.body?.questionId)
    const closed = () => new HttpError(409, 'Энэ асуултын санал хураалт хаагдсан байна.')
    if (!question.is_open) throw closed()

    const options = await optionsOf(db, question.id)
    let optionId = null
    let text = null
    if (options.length) {
      const option = options.find((o) => o.id === req.body.optionId)
      if (!option) throw new HttpError(400, 'Хариултаа сонгоно уу.')
      if (isOwnTeam(voter, option)) throw new HttpError(400, 'Өөрийн багийн хүнд санал өгөх боломжгүй.')
      optionId = option.id
    } else {
      text = clean(req.body.text)
      if (!text) throw new HttpError(400, 'Хариултаа бичнэ үү.')
      if (text.length > 200) throw new HttpError(400, 'Хариулт 200 тэмдэгтээс урт байна.')
    }
    // Шалгалт, бичилтийн завсар асуулт хаагдвал санал орохгүй: гарсан ялагч өөрчлөгдөхгүй
    const { changes } = await db.run(
      `INSERT OR IGNORE INTO answers (voter_id, question_id, option_id, text)
       SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM questions WHERE id = ? AND is_open = 1)`,
      voter.id, question.id, optionId, text, question.id)
    if (!changes) {
      const answered = await db.get('SELECT 1 FROM answers WHERE voter_id = ? AND question_id = ?', voter.id, question.id)
      throw answered ? new HttpError(409, 'Та энэ асуултад саналаа өгсөн байна.') : closed()
    }
    res.json(await voterState(voter))
  })

  router.get('/lottery', async (req, res) => {
    const ticket = await ticketOf(db, req)
    if (ticket) return res.json({ ticket: await ticketView(db, ticket) })
    const free = await db.all(
      'SELECT id, name, table_no AS "table" FROM members WHERE id NOT IN (SELECT member_id FROM tickets) ORDER BY id')
    // Энэ утсаар санал өгөхөөр бүртгүүлсэн бол зөвхөн тэр хүний дугаарыг авна
    const voter = await voterOf(req)
    const members = voter?.member_id ? free.filter((m) => m.id === voter.member_id) : free
    res.json({ ticket: null, owner: voter?.member_id ? voter.name : null, members, tables: lotterySettings(await loadSettings(db)).tables })
  })

  router.post('/lottery', async (req, res) => {
    let ticket = await ticketOf(db, req)
    if (!ticket) {
      const voter = await voterOf(req)
      if (voter?.member_id && voter.member_id !== Number(req.body?.memberId)) {
        throw new HttpError(409, `Энэ утсаар ${voter.name} нэрээр бүртгүүлсэн тул өөр хүний дугаар авах боломжгүй. Буруу бол зохион байгуулагчид хандана уу.`)
      }
      const drawn = await drawTicket(db, Number(req.body?.memberId), req.body?.table)
      setCookie(req, res, 'ticket', drawn.token)
      ticket = drawn.ticket
    }
    res.json({ ticket: await ticketView(db, ticket) })
  })

  // ---------- Нууц агентын зураг ----------
  const agentOf = async (req) => {
    const ticket = await ticketOf(db, req)
    if (!ticket?.is_agent) throw new HttpError(403, 'Энэ хуудсыг нээх эрхгүй байна.')
    return ticket
  }
  const photoCount = async (memberId) => (await db.get('SELECT COUNT(*) AS n FROM images WHERE member_id = ?', memberId)).n

  router.get('/agent/photos', async (req, res) => {
    res.json({ count: await photoCount((await agentOf(req)).member_id) })
  })

  router.post('/agent/photos', async (req, res) => {
    const { member_id: memberId } = await agentOf(req)
    if ((await photoCount(memberId)) >= MAX_AGENT_PHOTOS) throw new HttpError(409, `Нэг хүн ${MAX_AGENT_PHOTOS} хүртэл зураг илгээнэ.`)
    await db.run('INSERT INTO images (file, member_id, in_slides) VALUES (?, ?, 0)', await storage.receive(req, res, 'image'), memberId)
    res.status(201).json({ ok: true })
  })

  return router
}
