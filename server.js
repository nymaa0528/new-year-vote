import { randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import express from 'express'
import QRCode from 'qrcode'

const DAY = 24 * 60 * 60 * 1000

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** Утаснууд холбогдох Wi-Fi хаяг. VPN-ийн interface-ээс өмнө en/eth/wl-ийг сонгоно. */
export function lanAddress() {
  const all = Object.entries(networkInterfaces()).flatMap(([name, addrs]) =>
    addrs.filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, address: a.address })),
  )
  return (all.find((a) => /^(en|eth|wl|wi-?fi)/i.test(a.name)) ?? all[0])?.address ?? 'localhost'
}

const clean = (value) => (typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '')
/** "Бат", " бат " хоёрыг нэг гэж үзэх түлхүүр */
const keyOf = (value) => clean(value).toLowerCase()
const sha = (value) => createHash('sha256').update(String(value)).digest()

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, value] = part.trim().split('=')
    if (key === name) return value
  }
}

/** Файлын нэр, content-type-д итгэхгүй, эхний byte-уудаар нь зургийн төрлийг танина */
function imageExtension(data) {
  if (!Buffer.isBuffer(data)) return null
  if (data.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg'
  if (data.subarray(0, 4).toString('hex') === '89504e47') return 'png'
  if (data.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif'
  if (data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp'
  return null
}

function audioExtension(data) {
  if (!Buffer.isBuffer(data)) return null
  const text = (from, to) => data.subarray(from, to).toString('latin1')
  if (text(0, 3) === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0)) return 'mp3'
  if (text(4, 8) === 'ftyp') return 'm4a'
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav'
  if (text(0, 4) === 'OggS') return 'ogg'
  return null
}

const IMAGE_FILE = /^[0-9a-f]{24}\.(jpg|png|gif|webp)$/

function parseQuestion(body) {
  const text = clean(body?.text)
  if (!text) throw new HttpError(400, 'Асуултаа бичнэ үү.')
  if (text.length > 200) throw new HttpError(400, 'Асуулт 200 тэмдэгтээс урт байна.')
  const title = clean(body.title)
  if (title.length > 80) throw new HttpError(400, 'Шагналын нэр 80 тэмдэгтээс урт байна.')
  const options = (Array.isArray(body.options) ? body.options : [])
    .map((o) => ({ text: clean(o?.text), image: IMAGE_FILE.test(o?.image) ? o.image : null }))
    .filter((o) => o.text)
  if (options.length === 1) throw new HttpError(400, 'Дор хаяж 2 хариулт бичнэ үү.')
  if (options.some((o) => o.text.length > 100)) throw new HttpError(400, 'Хариулт 100 тэмдэгтээс урт байна.')
  if (new Set(options.map((o) => keyOf(o.text))).size !== options.length) throw new HttpError(400, 'Ижил хариулт давхардсан байна.')
  return { title, text, options }
}

export function createApp({ dbPath = ':memory:', imagesDir, adminPassword, publicUrl, port = 3000 }) {
  mkdirSync(imagesDir, { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 1
    );
    -- Сонголтгүй асуулт = чөлөөт хариулттай асуулт
    CREATE TABLE IF NOT EXISTS options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      text TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS voters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE,
      token TEXT NOT NULL UNIQUE
    );
    -- PRIMARY KEY нь нэг хүн нэг асуултад нэг л удаа санал өгөхийг баталгаажуулна
    CREATE TABLE IF NOT EXISTS answers (
      voter_id INTEGER NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      option_id INTEGER REFERENCES options(id),
      text TEXT,
      PRIMARY KEY (voter_id, question_id)
    );
    -- Санал хураалтаас өмнө тайзны дэлгэцэд гүйх зургууд
    CREATE TABLE IF NOT EXISTS images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file TEXT NOT NULL
    );
  `)
  // Өмнөх хувилбарын өгөгдлийн санд шинэ багануудыг нэмнэ
  const addColumn = (table, column) => {
    const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)
    if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`)
  }
  addColumn('questions', 'title')
  addColumn('options', 'image')

  const setting = (key, initial) => {
    db.prepare('INSERT OR IGNORE INTO settings VALUES (?, ?)').run(key, initial)
    return db.prepare('SELECT value FROM settings WHERE key = ?').get(key).value
  }
  const saveSetting = (key, value) =>
    db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value)
  const password = adminPassword || setting('password', randomBytes(5).toString('hex'))
  const adminToken = sha(setting('secret', randomBytes(32).toString('hex')) + password).toString('hex')

  const transaction = (fn) => {
    db.exec('BEGIN')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const optionsOf = (id) => db.prepare('SELECT id, text, image FROM options WHERE question_id = ? ORDER BY id').all(id)
  const addOptions = (id, options) => {
    const insert = db.prepare('INSERT INTO options (question_id, text, image) VALUES (?, ?, ?)')
    for (const option of options) insert.run(id, option.text, option.image)
  }
  const findQuestion = (id) => {
    const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(id) || 0)
    if (!question) throw new HttpError(404, 'Асуулт олдсонгүй.')
    return question
  }

  function resultsOf(id) {
    const options = optionsOf(id)
    if (options.length) {
      const count = db.prepare('SELECT COUNT(*) AS n FROM answers WHERE option_id = ?')
      return options.map((o) => ({ text: o.text, image: o.image, votes: count.get(o.id).n }))
    }
    const groups = new Map()
    for (const { text } of db.prepare('SELECT text FROM answers WHERE question_id = ? ORDER BY rowid').all(id)) {
      const group = groups.get(keyOf(text)) ?? { text, image: null, votes: 0 }
      group.votes++
      groups.set(keyOf(text), group)
    }
    return [...groups.values()].sort((a, b) => b.votes - a.votes)
  }

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', true) // ngrok-ийн ард https хаягийг зөв гаргана
  app.use(express.json({ limit: '20kb' }))

  const publicDir = fileURLToPath(new URL('./public', import.meta.url))
  app.use(express.static(publicDir, { extensions: ['html'] }))
  app.use('/fonts', express.static(fileURLToPath(new URL('./node_modules/@fontsource-variable/rubik', import.meta.url))))

  const setCookie = (req, res, name, value) =>
    res.cookie(name, value, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 30 * DAY })

  // ---------- Санал өгөгч ----------
  const voterOf = (req) => db.prepare('SELECT * FROM voters WHERE token = ?').get(readCookie(req, 'voter') ?? '')

  const voterState = (voter) => {
    const pending = db
      .prepare(
        `SELECT id, text FROM questions
         WHERE is_open = 1 AND id NOT IN (SELECT question_id FROM answers WHERE voter_id = ?) ORDER BY id`,
      )
      .all(voter.id)
    const answered = db.prepare('SELECT COUNT(*) AS n FROM answers WHERE voter_id = ?').get(voter.id).n
    return { name: voter.name, answered, pending: pending.map((q) => ({ ...q, options: optionsOf(q.id).map(({ id, text }) => ({ id, text })) })) }
  }

  app.get('/api/me', (req, res) => {
    const voter = voterOf(req)
    res.json(voter ? voterState(voter) : { name: null })
  })

  app.post('/api/join', (req, res) => {
    const existing = voterOf(req)
    if (existing) return res.json(voterState(existing))
    const name = clean(req.body?.name)
    if (name.length < 2) throw new HttpError(400, 'Нэрээ бичнэ үү.')
    if (name.length > 50) throw new HttpError(400, 'Нэр 50 тэмдэгтээс урт байна.')
    const token = randomBytes(24).toString('hex')
    const { changes } = db
      .prepare('INSERT OR IGNORE INTO voters (name, name_key, token) VALUES (?, ?, ?)')
      .run(name, keyOf(name), token)
    if (!changes) throw new HttpError(409, `“${name}” нэр бүртгэгдсэн байна. Овгийнхоо эхний үсгийг нэмж бичнэ үү.`)
    setCookie(req, res, 'voter', token)
    res.json(voterState({ id: db.prepare('SELECT id FROM voters WHERE token = ?').get(token).id, name }))
  })

  app.post('/api/vote', (req, res) => {
    const voter = voterOf(req)
    if (!voter) throw new HttpError(401, 'Эхлээд нэрээ бичнэ үү.')
    const question = findQuestion(req.body?.questionId)
    if (!question.is_open) throw new HttpError(409, 'Энэ асуултын санал хураалт хаагдсан байна.')

    const options = optionsOf(question.id)
    let optionId = null
    let text = null
    if (options.length) {
      optionId = options.find((o) => o.id === req.body.optionId)?.id
      if (!optionId) throw new HttpError(400, 'Хариултаа сонгоно уу.')
    } else {
      text = clean(req.body.text)
      if (!text) throw new HttpError(400, 'Хариултаа бичнэ үү.')
      if (text.length > 200) throw new HttpError(400, 'Хариулт 200 тэмдэгтээс урт байна.')
    }
    const { changes } = db
      .prepare('INSERT OR IGNORE INTO answers (voter_id, question_id, option_id, text) VALUES (?, ?, ?, ?)')
      .run(voter.id, question.id, optionId, text)
    if (!changes) throw new HttpError(409, 'Та энэ асуултад саналаа өгсөн байна.')
    res.json(voterState(voter))
  })

  // ---------- Удирдлага ----------
  app.post('/api/admin/login', (req, res) => {
    if (!timingSafeEqual(sha(req.body?.password), sha(password))) throw new HttpError(401, 'Нууц үг буруу байна.')
    setCookie(req, res, 'admin', adminToken)
    res.json({ ok: true })
  })

  const requireAdmin = (req, res, next) => {
    if (!timingSafeEqual(sha(readCookie(req, 'admin')), sha(adminToken))) throw new HttpError(401, 'Нэвтэрнэ үү.')
    next()
  }
  app.use('/images', requireAdmin, express.static(imagesDir, { maxAge: 30 * DAY, immutable: true }))
  const admin = express.Router()
  app.use('/api/admin', requireAdmin, admin)

  const voteUrl = (req) => {
    if (publicUrl) return publicUrl
    const isLocal = ['localhost', '127.0.0.1'].includes(req.hostname)
    return isLocal ? `http://${lanAddress()}:${port}` : `${req.protocol}://${req.host}`
  }

  // Тайзны дэлгэц төлөвөө асуух бүрдээ дуу нь бэлэн эсэхээ мэдэгдэнэ
  let stage = { sound: null, seenAt: 0 }
  let soundTests = 0

  admin.get('/state', async (req, res) => {
    if (['ready', 'locked'].includes(req.query.sound)) stage = { sound: req.query.sound, seenAt: Date.now() }
    const url = voteUrl(req)
    const questions = db.prepare('SELECT * FROM questions ORDER BY id').all().map((q) => {
      const results = resultsOf(q.id)
      return {
        id: q.id,
        title: q.title || '',
        text: q.text,
        isOpen: Boolean(q.is_open),
        isFreeText: optionsOf(q.id).length === 0,
        total: results.reduce((sum, r) => sum + r.votes, 0),
        results,
      }
    })
    const voters = db
      .prepare(
        `SELECT v.id, v.name, COUNT(a.question_id) AS answered
         FROM voters v LEFT JOIN answers a ON a.voter_id = v.id GROUP BY v.id ORDER BY v.id`,
      )
      .all()
    const images = db.prepare('SELECT id, file FROM images ORDER BY id').all()
    // Сонгосон асуулт устсан бол эхнийхийг харуулна
    const selected = (key) => (questions.find((q) => q.id === Number(setting(key, '0'))) ?? questions[0])?.id ?? null
    const music = setting('music', '')
    res.json({
      url,
      qr: await QRCode.toDataURL(url, { width: 800, margin: 2 }),
      questions,
      voters,
      images: images.map((i) => ({ id: i.id, url: `/images/${i.file}` })),
      screen: {
        mode: setting('screen_mode', 'images'),
        questionId: selected('screen_question'),
      },
      final: { questionId: selected('final_question'), revealed: setting('final_revealed', '') === '1', playing: setting('final_playing', '') === '1' },
      music: music && `/images/${music}`,
      sound: {
        volume: Number(setting('sound_volume', '80')),
        tests: soundTests,
        stage: Date.now() - stage.seenAt < 10_000 ? stage.sound : 'closed',
      },
    })
  })

  // ---------- Тайзны дэлгэц ----------
  const finalQuestion = () =>
    db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(setting('final_question', '0'))) ??
    db.prepare('SELECT * FROM questions ORDER BY id LIMIT 1').get()

  admin.patch('/screen', (req, res) => {
    const { mode, questionId, revealed, playing } = req.body ?? {}
    if (mode !== undefined && !['images', 'vote', 'final'].includes(mode)) throw new HttpError(400, 'Дэлгэцийн горим буруу байна.')
    const before = setting('screen_mode', 'images')
    const after = mode ?? before

    transaction(() => {
      if (before === 'final' && after !== 'final') {
        // Сүүлийн шагнал хүртэл гарсан бол (жишээ нь сургуулилт) дараагийн удаа эхнээс нь эхэлнэ
        const last = db.prepare('SELECT MAX(id) AS id FROM questions').get().id
        if (setting('final_revealed', '') === '1' && finalQuestion()?.id === last) saveSetting('final_question', '0')
      }
      if (questionId !== undefined) {
        saveSetting(after === 'final' ? 'final_question' : 'screen_question', String(findQuestion(questionId).id))
      }
      if (after === 'final') {
        const question = finalQuestion()
        if (!question) throw new HttpError(409, 'Эхлээд асуултаа нэмнэ үү.')
        if (before !== 'final' || questionId !== undefined) {
          // Шагнал бүр аягүй, ялагчаа нууж эхэлнэ. Ялагч өөрчлөгдөхгүйн тулд саналыг нь хаана.
          saveSetting('final_revealed', '')
          saveSetting('final_playing', '')
          db.prepare('UPDATE questions SET is_open = 0 WHERE id = ?').run(question.id)
        } else if (revealed) {
          if (!db.prepare('SELECT 1 FROM answers WHERE question_id = ?').get(question.id)) {
            throw new HttpError(409, 'Энэ асуултад санал ирээгүй тул ялагч алга.')
          }
          saveSetting('final_revealed', '1')
          saveSetting('final_playing', '')
        } else if (playing !== undefined) {
          saveSetting('final_playing', playing ? '1' : '')
        }
      }
      saveSetting('screen_mode', after)
    })
    res.json({ ok: true })
  })

  const rawFile = express.raw({ type: () => true, limit: '25mb' })
  const saveFile = (data, extension) => {
    const file = `${randomBytes(12).toString('hex')}.${extension}`
    writeFileSync(join(imagesDir, file), data)
    return file
  }
  const removeFile = (file) => file && rmSync(join(imagesDir, file), { force: true })
  const saveImage = (data) => {
    const extension = imageExtension(data)
    if (!extension) throw new HttpError(400, 'JPG, PNG, WEBP эсвэл GIF зураг оруулна уу.')
    return saveFile(data, extension)
  }

  admin.post('/images', rawFile, (req, res) => {
    const { lastInsertRowid } = db.prepare('INSERT INTO images (file) VALUES (?)').run(saveImage(req.body))
    res.status(201).json({ id: Number(lastInsertRowid) })
  })

  // Хариултын зураг: нэрийг нь асуултаа хадгалахдаа хамт илгээнэ
  admin.post('/option-images', rawFile, (req, res) => {
    res.status(201).json({ image: saveImage(req.body) })
  })

  admin.patch('/sound', (req, res) => {
    const { volume } = req.body ?? {}
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) throw new HttpError(400, 'Дууны хэмжээ 0-100 байна.')
    saveSetting('sound_volume', String(volume))
    res.json({ ok: true })
  })

  admin.post('/sound/test', (req, res) => {
    soundTests++
    res.json({ ok: true })
  })

  admin.post('/music', rawFile, (req, res) => {
    const extension = audioExtension(req.body)
    if (!extension) throw new HttpError(400, 'MP3, M4A, WAV эсвэл OGG ая оруулна уу.')
    const previous = setting('music', '')
    saveSetting('music', saveFile(req.body, extension))
    removeFile(previous)
    res.status(201).json({ ok: true })
  })

  admin.delete('/music', (req, res) => {
    const previous = setting('music', '')
    saveSetting('music', '')
    removeFile(previous)
    res.json({ ok: true })
  })

  admin.delete('/images/:id', (req, res) => {
    const image = db.prepare('SELECT * FROM images WHERE id = ?').get(Number(req.params.id) || 0)
    if (!image) throw new HttpError(404, 'Зураг олдсонгүй.')
    db.prepare('DELETE FROM images WHERE id = ?').run(image.id)
    removeFile(image.file)
    res.json({ ok: true })
  })

  admin.post('/questions', (req, res) => {
    const { title, text, options } = parseQuestion(req.body)
    const id = transaction(() => {
      const { lastInsertRowid } = db.prepare('INSERT INTO questions (title, text) VALUES (?, ?)').run(title, text)
      addOptions(lastInsertRowid, options)
      return Number(lastInsertRowid)
    })
    res.status(201).json({ id })
  })

  admin.put('/questions/:id', (req, res) => {
    const current = findQuestion(req.params.id)
    const { title, text, options } = parseQuestion(req.body)
    const before = optionsOf(current.id)
    transaction(() => {
      if (db.prepare('SELECT 1 FROM answers WHERE question_id = ?').get(current.id)) {
        // Санал орсны дараа зөвхөн шагналын нэр, зургийг солино
        const isSame = text === current.text && options.length === before.length && options.every((o, i) => o.text === before[i].text)
        if (!isSame) throw new HttpError(409, 'Санал орсон асуулт, хариултын бичгийг засах боломжгүй.')
        const update = db.prepare('UPDATE options SET image = ? WHERE id = ?')
        options.forEach((o, i) => update.run(o.image, before[i].id))
      } else {
        db.prepare('DELETE FROM options WHERE question_id = ?').run(current.id)
        addOptions(current.id, options)
      }
      db.prepare('UPDATE questions SET title = ?, text = ? WHERE id = ?').run(title, text, current.id)
    })
    const kept = new Set(options.map((o) => o.image))
    for (const { image } of before) if (!kept.has(image)) removeFile(image)
    res.json({ ok: true })
  })

  admin.patch('/questions/:id', (req, res) => {
    const { id } = findQuestion(req.params.id)
    db.prepare('UPDATE questions SET is_open = ? WHERE id = ?').run(req.body?.isOpen ? 1 : 0, id)
    res.json({ ok: true })
  })

  admin.delete('/questions/:id', (req, res) => {
    const { id } = findQuestion(req.params.id)
    const images = optionsOf(id).map((o) => o.image)
    transaction(() => {
      db.prepare('DELETE FROM answers WHERE question_id = ?').run(id)
      db.prepare('DELETE FROM questions WHERE id = ?').run(id)
    })
    images.forEach(removeFile)
    res.json({ ok: true })
  })

  admin.delete('/voters/:id', (req, res) => {
    db.prepare('DELETE FROM voters WHERE id = ?').run(Number(req.params.id) || 0)
    res.json({ ok: true })
  })

  app.use((error, req, res, next) => {
    const status = error.status ?? 500
    if (status >= 500) console.error(error)
    if (status === 413) return res.status(413).json({ error: 'Файл хэт том байна. 25 MB-аас бага байх ёстой.' })
    res.status(status).json({ error: error instanceof HttpError ? error.message : 'Алдаа гарлаа. Дахин оролдоно уу.' })
  })

  return { app, password }
}
