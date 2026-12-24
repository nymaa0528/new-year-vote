import { randomInt } from 'node:crypto'
import express from 'express'
import QRCode from 'qrcode'
import { AGENTS_QUERY, agentState, lastAgentStep, saveAgents } from './agents.js'
import { SAVE_SETTING, settingsFrom } from './db.js'
import { lotterySettings, saveLottery, saveTeams, writeRoster } from './lottery.js'
import { dubState } from './media.js'
import { RESULT_QUERIES, findQuestion, insertOptions, optionsOf, parseQuestion, questionsWithResults } from './questions.js'
import { saveScores, scoreState } from './scores.js'
import { HttpError, lanAddress } from './util.js'

const SCREEN_MODES = ['images', 'game1', 'vote', 'dub', 'game3', 'final', 'hero', 'draw', 'scores']
const SPIN_MS = 13000 // тайзны хүрд эргэх хугацаа
const BACKDROPS = ['slides', 'artist', 'party'] // “Зураг” хэсэгт тайзан дээр гарах зүйл
const STAGE_TIMEOUT_MS = 10_000
const STAGE_SAVE_MS = 4000 // тайзны дэлгэц секунд тутам асуудаг тул төлөвийг нь бүр бичихгүй

const screenMode = (setting) => (SCREEN_MODES.includes(setting('screen_mode')) ? setting('screen_mode') : 'images')
const removesWinners = (setting) => setting('draw_remove', '1') === '1'

const isShuffling = (setting) => setting('draw_shuffling') === '1'

/** Хүрдэн дээрх хүмүүс: сугалаа авсан, тохиргооноос хамаарч өмнө тодорсон хүнгүй. Хольсон бол хольсон дарааллаар. */
function drawPool(tickets, draws, setting) {
  const drawn = new Set(removesWinners(setting) ? draws.map((d) => d.number) : [])
  const order = JSON.parse(setting('draw_order', '[]'))
  const rank = (number) => (order.includes(number) ? order.indexOf(number) : order.length + number)
  return tickets.filter((t) => t.number && !drawn.has(t.number)).sort((a, b) => rank(a.number) - rank(b.number))
}

function shuffled(items) {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

function drawState(tickets, draws, setting) {
  const latest = draws.at(-1)
  return {
    spinMs: SPIN_MS,
    removeWinners: removesWinners(setting),
    shuffling: isShuffling(setting),
    // Сүүлийн азтнаас хойш хольсон бол тайзан дээр азтныг биш, хүрдийг харуулна
    shuffled: Boolean(latest) && Number(setting('draw_shuffled_at', '0')) > latest.created_at,
    pool: drawPool(tickets, draws, setting).map((t) => t.number),
    current: latest && {
      id: latest.id,
      number: latest.number,
      name: latest.name,
      table: latest.table_no,
      segments: JSON.parse(latest.segments),
      ageMs: Date.now() - latest.created_at,
    },
    winners: draws.map((d) => ({ id: d.id, number: d.number, name: d.name, table: d.table_no })),
  }
}

const qrCodes = new Map() // тайзны дэлгэц секунд тутам асуудаг тул дахин зурахгүй
async function qrOf(url) {
  if (!qrCodes.has(url)) qrCodes.set(url, await QRCode.toDataURL(url, { width: 800, margin: 2 }))
  return qrCodes.get(url)
}

export function adminRoutes(db, storage, { rosterPath, publicUrl, port, httpsPort, camera }) {
  const router = express.Router()

  const voteUrl = (req) => {
    if (publicUrl) return publicUrl
    const isLocal = ['localhost', '127.0.0.1'].includes(req.hostname)
    return isLocal ? `http://${lanAddress()}:${port}` : `${req.protocol}://${req.host}`
  }

  // Тайзны дэлгэц төлөвөө асуух бүрдээ дуу нь бэлэн эсэхээ мэдэгдэнэ
  async function stageSound(reported, setting) {
    const age = Date.now() - Number(setting('stage_seen_at', '0'))
    const saved = age < STAGE_TIMEOUT_MS ? setting('stage_sound') : 'closed'
    if (!['ready', 'locked'].includes(reported)) return saved
    if (reported !== saved || age > STAGE_SAVE_MS) {
      await db.writeAll([SAVE_SETTING, 'stage_sound', reported], [SAVE_SETTING, 'stage_seen_at', String(Date.now())])
    }
    return reported
  }

  router.get('/state', async (req, res) => {
    const url = voteUrl(req)
    const lotteryUrl = `${url.replace(/\/+$/, '')}/lottery`
    const cameraUrl = httpsPort ? `https://${lanAddress()}:${httpsPort}/camera` : null
    const [settingRows, images, videos, draws, members, voters, agents, ...resultRows] = await db.read(
      ['SELECT * FROM settings'],
      ['SELECT i.id, i.file, i.in_slides, i.member_id, m.name FROM images i LEFT JOIN members m ON m.id = i.member_id ORDER BY i.id'],
      ['SELECT id, name, file FROM videos ORDER BY id'],
      ['SELECT * FROM draws ORDER BY id'],
      [`SELECT m.id, m.name, m.table_no AS assignedTable, m.team, t.number, t.table_no AS "table", a.member_id IS NOT NULL AS isAgent
        FROM members m LEFT JOIN tickets t ON t.member_id = m.id LEFT JOIN agents a ON a.member_id = m.id ORDER BY m.id`],
      [`SELECT v.id, v.name, COUNT(a.question_id) AS answered
        FROM voters v LEFT JOIN answers a ON a.voter_id = v.id GROUP BY v.id ORDER BY v.id`],
      [AGENTS_QUERY],
      ...RESULT_QUERIES,
    )
    const setting = settingsFrom(settingRows)
    const questions = questionsWithResults(resultRows)
    // Сонгосон асуулт устсан бол эхнийхийг харуулна
    const selected = (key) => (questions.find((q) => q.id === Number(setting(key, '0'))) ?? questions[0])?.id ?? null
    const finalId = selected('final_question')
    const isPodium = questions.find((q) => q.id === finalId)?.isPodium
    const music = setting('music')
    const agentMusic = setting('agent_music')
    res.json({
      url,
      qr: await qrOf(url),
      uploads: storage.kind,
      lottery: {
        url: lotteryUrl,
        qr: await qrOf(lotteryUrl),
        ...lotterySettings(setting),
        members: members.map((m) => ({ ...m, isAgent: Boolean(m.isAgent) })),
      },
      questions,
      voters,
      images: images.map((i) => ({
        id: i.id, url: `/images/${i.file}`, inSlides: Boolean(i.in_slides), isFromAgent: i.member_id !== null, agent: i.name,
      })),
      screen: {
        mode: screenMode(setting),
        questionId: selected('screen_question'),
        backdrop: BACKDROPS.includes(setting('screen_backdrop')) ? setting('screen_backdrop') : 'slides',
        quizStep: Number(setting('quiz_step', '0')),
        quizRevealed: setting('quiz_revealed') === '1',
        quizPlaying: setting('quiz_playing') === '1',
        // Асуултыг эхнээс нь эхлүүлэх бүрд нэмэгдэнэ
        quizRun: Number(setting('quiz_run', '0')),
        // Тайзан дээр тогтоосон зураг, null бол ээлжлэн солигдоно
        imageId: images.find((i) => i.id === Number(setting('screen_image', '0')))?.id ?? null,
      },
      draw: drawState(members, draws, setting),
      agents: agentState(agents, setting),
      scores: scoreState(setting),
      dub: dubState(videos, setting),
      final: {
        questionId: finalId,
        started: setting('final_started') === '1',
        revealed: setting('final_revealed') === '1',
        // Хамгийн сүүлд зарласан байр: 3 → 2 → 1
        place: (isPodium && Number(setting('final_place'))) || null,
        playing: setting('final_playing') === '1',
      },
      camera: {
        url: cameraUrl,
        qr: cameraUrl && (await qrOf(cameraUrl)),
        connected: Boolean(camera?.connected()),
        showing: Boolean(camera?.showing()),
      },
      music: music && `/images/${music}`,
      agentMusic: agentMusic && `/images/${agentMusic}`,
      sound: {
        volume: Number(setting('sound_volume', '80')),
        tests: Number(setting('sound_tests', '0')),
        stage: await stageSound(req.query.sound, setting),
      },
    })
  })

  router.patch('/screen', async (req, res) => {
    const { mode, questionId, started, revealed, place, playing, backdrop, quizStep, quizRevealed, quizPlaying, quizRestart, agentStep, scoreStep, imageId } = req.body ?? {}
    if (mode !== undefined && !SCREEN_MODES.includes(mode)) throw new HttpError(400, 'Дэлгэцийн горим буруу байна.')
    if (backdrop !== undefined && !BACKDROPS.includes(backdrop)) throw new HttpError(400, 'Дэлгэцийн төрөл буруу байна.')
    // Quiz-ийн хуудасны тоо тайзны кодонд байдаг тул энд зөвхөн хязгаарыг шалгана
    if (quizStep !== undefined && !(Number.isInteger(quizStep) && quizStep >= 0 && quizStep < 100)) throw new HttpError(400, 'Quiz-ийн алхам буруу байна.')

    await db.transaction(async (tx) => {
      const [settingRows, questions] = await tx.read(['SELECT * FROM settings'], ['SELECT id, is_podium FROM questions ORDER BY id'])
      const setting = settingsFrom(settingRows)
      const before = screenMode(setting)
      const after = mode ?? before
      const changes = []
      if (questionId !== undefined && !questions.some((q) => q.id === Number(questionId))) throw new HttpError(404, 'Асуулт олдсонгүй.')
      const finalId = Number(after === 'final' && questionId !== undefined ? questionId : setting('final_question', '0'))
      const question = questions.find((q) => q.id === finalId) ?? questions[0]

      if (before === 'final' && after !== 'final') {
        // Сүүлийн шагнал хүртэл гарсан бол (жишээ нь сургуулилт) дараагийн удаа эхнээс нь эхэлнэ
        if (setting('final_revealed') === '1' && question?.id === questions.at(-1)?.id) changes.push(['final_question', '0'])
      }
      if (questionId !== undefined) changes.push([after === 'final' ? 'final_question' : 'screen_question', String(Number(questionId))])
      if (after === 'final') {
        if (!question) throw new HttpError(409, 'Эхлээд асуултаа нэмнэ үү.')
        if (before !== 'final' || questionId !== undefined) {
          // Шагнал бүр эхлээд нэрээ харуулж, аягүй, ялагчаа нууж эхэлнэ. Ялагч өөрчлөгдөхгүйн тулд саналыг нь хаана.
          changes.push(['final_started', ''], ['final_revealed', ''], ['final_place', ''], ['final_playing', ''])
          await tx.run('UPDATE questions SET is_open = 0 WHERE id = ?', question.id)
        } else if (revealed || place !== undefined) {
          const announced = revealed ? 1 : place
          if (![1, 2, 3].includes(announced) || (announced > 1 && !question.is_podium)) throw new HttpError(400, 'Байр буруу байна.')
          if (announced > 1 && announced >= Number(setting('final_place') || 4)) throw new HttpError(409, 'Энэ байрыг аль хэдийн зарласан байна.')
          if (!(await tx.get('SELECT 1 FROM answers WHERE question_id = ? LIMIT 1', question.id))) {
            throw new HttpError(409, 'Энэ асуултад санал ирээгүй тул ялагч алга.')
          }
          changes.push(['final_started', '1'], ['final_revealed', announced === 1 ? '1' : ''], ['final_place', String(announced)], ['final_playing', ''])
        } else if (started) changes.push(['final_started', '1'])
        else if (playing !== undefined) changes.push(['final_playing', playing ? '1' : ''])
      }
      if (before !== 'hero' && after === 'hero') changes.push(['agent_step', '0'])
      if (agentStep !== undefined) {
        const { count } = await tx.get('SELECT COUNT(*) AS count FROM agents')
        if (!Number.isInteger(agentStep) || agentStep < 0 || agentStep > lastAgentStep(count)) throw new HttpError(400, 'Агент олдсонгүй.')
        changes.push(['agent_step', String(agentStep)])
      }
      if (before !== 'scores' && after === 'scores') changes.push(['score_step', '0'])
      if (scoreStep !== undefined) {
        if (!Number.isInteger(scoreStep) || scoreStep < 0 || scoreStep > scoreState(setting).rounds.length) throw new HttpError(400, 'Үе олдсонгүй.')
        changes.push(['score_step', String(scoreStep)])
      }
      if (before !== 'images' && after === 'images') changes.push(['screen_image', '0'])
      if (imageId !== undefined) {
        if (imageId !== null && !(await tx.get('SELECT 1 FROM images WHERE id = ?', Number(imageId) || 0))) throw new HttpError(404, 'Зураг олдсонгүй.')
        changes.push(['screen_image', String(Number(imageId))])
      }
      if (backdrop !== undefined) changes.push(['screen_backdrop', backdrop])
      if (quizStep !== undefined) changes.push(['quiz_step', String(quizStep)], ['quiz_revealed', ''], ['quiz_playing', ''])
      if (quizRevealed !== undefined) changes.push(['quiz_revealed', quizRevealed ? '1' : ''])
      if (quizPlaying !== undefined) changes.push(['quiz_playing', quizPlaying ? '1' : ''])
      if (quizRestart) changes.push(['quiz_playing', '1'], ['quiz_run', String(Number(setting('quiz_run', '0')) + 1)])
      if (before !== after) changes.push(['quiz_playing', ''], ['dub_playing', ''], ['dub_view', 'menu'])
      changes.push(['screen_mode', after])
      await tx.writeAll(...changes.map(([key, value]) => [SAVE_SETTING, key, value]))
    })
    res.json({ ok: true })
  })

  router.put('/agents', async (req, res) => {
    await storage.remove(await db.transaction((tx) => saveAgents(tx, req.body)))
    res.json({ ok: true })
  })

  router.put('/scores', async (req, res) => {
    await db.transaction((tx) => saveScores(tx, req.body))
    res.json({ ok: true })
  })

  router.patch('/sound', async (req, res) => {
    const { volume } = req.body ?? {}
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) throw new HttpError(400, 'Дууны хэмжээ 0-100 байна.')
    await db.run(SAVE_SETTING, 'sound_volume', String(volume))
    res.json({ ok: true })
  })

  router.post('/sound/test', async (req, res) => {
    await db.run(`INSERT INTO settings VALUES ('sound_tests', '1')
      ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)`)
    res.json({ ok: true })
  })

  // ---------- Асуулт ----------
  router.post('/questions', async (req, res) => {
    const { title, text, options, isPodium } = parseQuestion(req.body)
    const id = await db.transaction(async (tx) => {
      const { id } = await tx.run('INSERT INTO questions (title, text, is_podium) VALUES (?, ?, ?)', title, text, isPodium)
      await tx.writeAll(...insertOptions(id, options))
      return id
    })
    res.status(201).json({ id })
  })

  router.put('/questions/:id', async (req, res) => {
    const { title, text, options, isPodium } = parseQuestion(req.body)
    const before = await db.transaction(async (tx) => {
      const current = await findQuestion(tx, req.params.id)
      const existing = await optionsOf(tx, current.id)
      const changes = [['UPDATE questions SET title = ?, text = ?, is_podium = ? WHERE id = ?', title, text, isPodium, current.id]]
      // Санал хариултынхаа id-тай холбоотой тул бичгийг нь засахад алдагдахгүй. Санал авсан хариултыг л хасахгүй.
      const known = new Set(existing.map((o) => o.id))
      const kept = new Set(options.map((o) => o.id).filter((id) => known.has(id)))
      const answers = await tx.all('SELECT option_id, COUNT(*) AS n FROM answers WHERE question_id = ? GROUP BY option_id', current.id)
      const isTypeChanged = Boolean(options.length) !== Boolean(existing.length)
      if (answers.length && isTypeChanged) throw new HttpError(409, 'Санал орсон асуултын төрлийг солих боломжгүй.')
      const lost = existing.find((o) => !kept.has(o.id) && answers.some((a) => a.option_id === o.id))
      if (lost) throw new HttpError(409, `“${lost.text}” санал авсан тул хасах боломжгүй.`)
      changes.push(
        ...existing.filter((o) => !kept.has(o.id)).map((o) => ['DELETE FROM options WHERE id = ?', o.id]),
        ...options.filter((o) => kept.has(o.id)).map((o) => ['UPDATE options SET text = ?, image = ?, team = ? WHERE id = ?', o.text, o.image, o.team, o.id]),
        ...insertOptions(current.id, options.filter((o) => !kept.has(o.id))),
      )
      await tx.writeAll(...changes)
      return existing
    })
    const kept = new Set(options.map((o) => o.image))
    await storage.remove(before.map((o) => o.image).filter((image) => !kept.has(image)))
    res.json({ ok: true })
  })

  router.patch('/questions/:id', async (req, res) => {
    const { id } = await findQuestion(db, req.params.id)
    await db.run('UPDATE questions SET is_open = ? WHERE id = ?', req.body?.isOpen ? 1 : 0, id)
    res.json({ ok: true })
  })

  router.delete('/questions/:id', async (req, res) => {
    const { id } = await findQuestion(db, req.params.id)
    const options = await optionsOf(db, id)
    await db.writeAll(
      ['DELETE FROM answers WHERE question_id = ?', id],
      ['DELETE FROM options WHERE question_id = ?', id],
      ['DELETE FROM questions WHERE id = ?', id],
    )
    await storage.remove(options.map((o) => o.image))
    res.json({ ok: true })
  })

  router.delete('/voters/:id', async (req, res) => {
    const id = Number(req.params.id) || 0
    await db.writeAll(['DELETE FROM answers WHERE voter_id = ?', id], ['DELETE FROM voters WHERE id = ?', id])
    res.json({ ok: true })
  })

  // ---------- Сугалаа ----------
  router.put('/lottery', async (req, res) => {
    await db.transaction(async (tx) => {
      await saveLottery(tx, req.body ?? {})
      await writeRoster(tx, rosterPath)
    })
    res.json({ ok: true })
  })

  router.put('/teams', async (req, res) => {
    await db.transaction(async (tx) => {
      await saveTeams(tx, Array.isArray(req.body?.teams) ? req.body.teams : [])
      await writeRoster(tx, rosterPath)
    })
    res.json({ ok: true })
  })

  // Буруу нэр сонгосон хүний дугаарыг цуцалж, дахин авах боломж олгоно
  router.delete('/lottery/tickets/:memberId', async (req, res) => {
    const { changes } = await db.run('DELETE FROM tickets WHERE member_id = ?', Number(req.params.memberId) || 0)
    if (!changes) throw new HttpError(404, 'Сугалаа олдсонгүй.')
    res.json({ ok: true })
  })

  router.delete('/lottery/tickets', async (req, res) => {
    await db.writeAll(
      ['DELETE FROM draws'], ['DELETE FROM tickets'],
      // Холиж байхад устгавал хүрд гацахгүй, шинэ сугалаа эрэмбэтэй эхэлнэ
      ["DELETE FROM settings WHERE key IN ('draw_shuffling', 'draw_order', 'draw_shuffled_at')"],
    )
    res.json({ ok: true })
  })

  // ---------- Азтан ----------
  // Азтныг серверт сонгох тул хэдэн дэлгэц нээлттэй байсан ч ижил гарна
  router.post('/draws', async (req, res) => {
    const number = await db.transaction(async (tx) => {
      const [settingRows, draws, tickets] = await tx.read(
        ['SELECT * FROM settings'],
        ['SELECT * FROM draws ORDER BY id'],
        ['SELECT t.number, t.table_no, m.name FROM tickets t JOIN members m ON m.id = t.member_id'],
      )
      const latest = draws.at(-1)
      if (latest && Date.now() - latest.created_at < SPIN_MS) throw new HttpError(409, 'Хүрд эргэж байна. Зогстол хүлээнэ үү.')
      const setting = settingsFrom(settingRows)
      if (isShuffling(setting)) throw new HttpError(409, 'Дугаарууд холилдож байна. Эхлээд зогсооно уу.')
      const pool = drawPool(tickets, draws, setting)
      if (!pool.length) throw new HttpError(409, 'Тодруулах дугаар үлдээгүй байна.')
      const picked = pool[randomInt(pool.length)]
      await tx.writeAll(
        ['INSERT INTO draws (number, name, table_no, segments, created_at) VALUES (?, ?, ?, ?, ?)',
          picked.number, picked.name, picked.table_no, JSON.stringify(pool.map((t) => t.number)), Date.now()],
        [SAVE_SETTING, 'screen_mode', 'draw'],
      )
      return picked.number
    })
    res.status(201).json({ number })
  })

  // Холиж эхлэхэд тайзан дээр дугаарууд байраа сольж эхэлнэ, зогсооход эцсийн дарааллыг серверт сонгоно
  router.put('/draws/shuffle', async (req, res) => {
    const active = Boolean(req.body?.active)
    await db.transaction(async (tx) => {
      const [settingRows, draws, tickets] = await tx.read(
        ['SELECT * FROM settings'],
        ['SELECT * FROM draws ORDER BY id'],
        ['SELECT t.number FROM tickets t'],
      )
      const latest = draws.at(-1)
      if (latest && Date.now() - latest.created_at < SPIN_MS) throw new HttpError(409, 'Хүрд эргэж байна. Зогстол хүлээнэ үү.')
      const setting = settingsFrom(settingRows)
      if (active) {
        await tx.writeAll(
          [SAVE_SETTING, 'draw_shuffling', '1'],
          [SAVE_SETTING, 'draw_shuffled_at', String(Date.now())],
          [SAVE_SETTING, 'screen_mode', 'draw'],
        )
      } else if (isShuffling(setting)) {
        const order = shuffled(drawPool(tickets, draws, setting).map((t) => t.number))
        await tx.writeAll([SAVE_SETTING, 'draw_shuffling', ''], [SAVE_SETTING, 'draw_order', JSON.stringify(order)])
      }
    })
    res.json({ ok: true })
  })

  router.patch('/draws', async (req, res) => {
    await db.run(SAVE_SETTING, 'draw_remove', req.body?.removeWinners ? '1' : '')
    res.json({ ok: true })
  })

  // Азтан ирээгүй бол хасаад дахин эргүүлнэ: хассан хүн дахин хүрдэн дээр гарна
  router.delete('/draws/:id', async (req, res) => {
    await db.run('DELETE FROM draws WHERE id = ?', Number(req.params.id) || 0)
    res.json({ ok: true })
  })

  router.delete('/draws', async (req, res) => {
    await db.run('DELETE FROM draws')
    res.json({ ok: true })
  })

  return router
}
