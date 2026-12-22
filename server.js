import { randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { join, parse } from 'node:path'
import { pipeline } from 'node:stream/promises'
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

async function videoExtension(path) {
  const file = await open(path)
  try {
    const { buffer } = await file.read(Buffer.alloc(12), 0, 12, 0)
    if (buffer.subarray(4, 8).toString('latin1') === 'ftyp') return 'mp4'
    if (buffer.subarray(0, 4).toString('hex') === '1a45dfa3') return 'webm'
    return null
  } finally {
    await file.close()
  }
}

const SCREEN_MODES = ['images', 'vote', 'final', 'draw', 'dub']
const SPIN_MS = 13000 // тайзны хүрд эргэх хугацаа (public/screen.html-тэй ижил)
const IMAGE_FILE = /^[0-9a-f]{24}\.(jpg|png|gif|webp)$/

function parseQuestion(body) {
  const text = clean(body?.text)
  if (!text) throw new HttpError(400, 'Асуултаа бичнэ үү.')
  if (text.length > 200) throw new HttpError(400, 'Асуулт 200 тэмдэгтээс урт байна.')
  const title = clean(body.title)
  if (title.length > 80) throw new HttpError(400, 'Шагналын нэр 80 тэмдэгтээс урт байна.')
  const options = (Array.isArray(body.options) ? body.options : [])
    .map((o) => ({ text: clean(o?.text), image: IMAGE_FILE.test(o?.image) ? o.image : null, team: clean(o?.team).slice(0, 40) || null }))
    .filter((o) => o.text)
  if (options.length === 1) throw new HttpError(400, 'Дор хаяж 2 хариулт бичнэ үү.')
  if (options.some((o) => o.text.length > 100)) throw new HttpError(400, 'Хариулт 100 тэмдэгтээс урт байна.')
  if (new Set(options.map((o) => keyOf(o.text))).size !== options.length) throw new HttpError(400, 'Ижил хариулт давхардсан байна.')
  return { title, text, options }
}

export function createApp({ dbPath = ':memory:', imagesDir, videosDir, rosterPath, adminPassword, publicUrl, port = 3000 }) {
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
    -- Тайзан дээр хүмүүс микрофоноор дуу оруулах бичлэгүүд
    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      file TEXT NOT NULL
    );
    -- Сугалаа: зохион байгуулагчийн оруулсан хүмүүс
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE
    );
    -- UNIQUE нь нэг хүн нэг л дугаар авч, дугаар давхцахгүйг баталгаажуулна
    CREATE TABLE IF NOT EXISTS tickets (
      member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
      number INTEGER NOT NULL UNIQUE,
      table_no INTEGER NOT NULL,
      is_imposter INTEGER NOT NULL DEFAULT 0,
      token TEXT NOT NULL UNIQUE
    );
    -- Ширээний хэд дэх хүн imposter болох вэ
    CREATE TABLE IF NOT EXISTS table_slots (table_no INTEGER PRIMARY KEY, slot INTEGER NOT NULL);
    -- Тайзан дээр тодорсон азтан. segments нь тэр үед хүрдэн дээр байсан дугаарууд.
    CREATE TABLE IF NOT EXISTS draws (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number INTEGER NOT NULL,
      name TEXT NOT NULL,
      table_no INTEGER NOT NULL,
      segments TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `)
  // Өмнөх хувилбарын өгөгдлийн санд шинэ багануудыг нэмнэ
  const addColumn = (table, column, type = 'TEXT') => {
    const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)
    if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
  }
  addColumn('questions', 'title')
  addColumn('options', 'image')
  addColumn('members', 'table_no', 'INTEGER') // хуваарилсан ширээ, хоосон бол хүн өөрөө сонгоно
  addColumn('members', 'team') // санал хураалтын баг: өөрийн багийн хүнд санал өгөхгүй
  addColumn('options', 'team')
  addColumn('voters', 'member_id', 'INTEGER')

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

  const optionsOf = (id) => db.prepare('SELECT id, text, image, team FROM options WHERE question_id = ? ORDER BY id').all(id)
  const addOptions = (id, options) => {
    const insert = db.prepare('INSERT INTO options (question_id, text, image, team) VALUES (?, ?, ?, ?)')
    for (const option of options) insert.run(id, option.text, option.image, option.team)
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
      return options.map((o) => ({ text: o.text, image: o.image, team: o.team, votes: count.get(o.id).n }))
    }
    const groups = new Map()
    for (const { text } of db.prepare('SELECT text FROM answers WHERE question_id = ? ORDER BY rowid').all(id)) {
      const group = groups.get(keyOf(text)) ?? { text, image: null, votes: 0 }
      group.votes++
      groups.set(keyOf(text), group)
    }
    return [...groups.values()].sort((a, b) => b.votes - a.votes)
  }

  // ---------- Сугалаа ----------
  const DEFAULT_IMPOSTER = 'Чи энэ ширээний imposter. Үүнийг хэнд ч бүү хэлээрэй!'
  const DEFAULT_GREETING = 'Шинэ оны мэнд хүргэе! Сайхан амарч, хөгжилдөөрэй.'
  const lotterySettings = () => ({
    tables: Number(setting('lottery_tables', '5')),
    imposterText: setting('lottery_imposter', DEFAULT_IMPOSTER),
    greeting: setting('lottery_greeting', DEFAULT_GREETING),
  })
  const ticketOf = (req) =>
    db.prepare('SELECT t.*, m.name FROM tickets t JOIN members m ON m.id = t.member_id WHERE t.token = ?').get(readCookie(req, 'ticket') ?? '')
  const ticketView = (ticket) => {
    const { imposterText, greeting } = lotterySettings()
    return {
      name: ticket.name,
      number: ticket.number,
      table: ticket.table_no,
      isImposter: Boolean(ticket.is_imposter),
      text: ticket.is_imposter ? imposterText : greeting,
    }
  }

  /** Ширээ бүрийн эхний хэсэг хүний нэг нь imposter болно: ширээ дүүрэхгүй байсан ч imposter гарна */
  function tableSlot(table) {
    const slot = db.prepare('SELECT slot FROM table_slots WHERE table_no = ?').get(table)?.slot
    if (slot) return slot
    // Ширээний хуваарь байвал тэр ширээний хүний тоогоор, үгүй бол дунджаар тооцно
    const assigned = db.prepare('SELECT COUNT(*) AS n FROM members WHERE table_no = ?').get(table).n
    const members = db.prepare('SELECT COUNT(*) AS n FROM members').get().n
    const perTable = assigned || Math.max(1, Math.floor(members / lotterySettings().tables))
    const created = 1 + randomInt(Math.ceil(perTable * (assigned ? 0.8 : 0.6)))
    db.prepare('INSERT INTO table_slots VALUES (?, ?)').run(table, created)
    return created
  }

  function drawTicket(memberId, table) {
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId)
    if (!member) throw new HttpError(400, 'Нэрээ сонгоно уу.')
    if (member.table_no) table = member.table_no
    if (!(Number.isInteger(table) && table >= 1 && table <= lotterySettings().tables)) throw new HttpError(400, 'Ширээгээ сонгоно уу.')
    if (db.prepare('SELECT 1 FROM tickets WHERE member_id = ?').get(member.id)) {
      throw new HttpError(409, `${member.name} сугалааны дугаараа авсан байна. Буруу бол зохион байгуулагчид хандана уу.`)
    }
    const used = new Set(db.prepare('SELECT number FROM tickets').all().map((t) => t.number))
    const total = db.prepare('SELECT COUNT(*) AS n FROM members').get().n
    const free = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !used.has(n))
    const number = free[randomInt(free.length)]
    const hasImposter = db.prepare('SELECT 1 FROM tickets WHERE table_no = ? AND is_imposter = 1').get(table)
    const seat = db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE table_no = ?').get(table).n + 1
    const isImposter = !hasImposter && seat >= tableSlot(table)
    const token = randomBytes(24).toString('hex')
    db.prepare('INSERT INTO tickets (member_id, number, table_no, is_imposter, token) VALUES (?, ?, ?, ?, ?)')
      .run(member.id, number, table, isImposter ? 1 : 0, token)
    return token
  }

  function saveLottery({ members, tables, imposterText, greeting }) {
    if (!(Number.isInteger(tables) && tables >= 1 && tables <= 100)) throw new HttpError(400, 'Ширээний тоо 1-100 байна.')
    const list = (Array.isArray(members) ? members : [])
      .map((m) => ({ name: clean(m?.name), table: m?.table ?? null }))
      .filter((m) => m.name)
    const keys = new Set(list.map((m) => keyOf(m.name)))
    if (keys.size !== list.length) throw new HttpError(400, 'Нэг нэр хоёр удаа бичигдсэн байна.')
    if (list.some((m) => m.name.length > 60)) throw new HttpError(400, 'Нэр 60 тэмдэгтээс урт байна.')
    const wrong = list.find((m) => m.table !== null && !(Number.isInteger(m.table) && m.table >= 1 && m.table <= tables))
    if (wrong) throw new HttpError(400, `${wrong.name}-ийн ширээ 1-${tables} хооронд байх ёстой.`)
    const texts = [clean(imposterText), clean(greeting)]
    if (texts.some((text) => !text || text.length > 300)) throw new HttpError(400, 'Тайлбар, мэндчилгээг 300 хүртэл тэмдэгтээр бичнэ үү.')
    const usedTable = db.prepare('SELECT MAX(table_no) AS n FROM tickets').get().n ?? 0
    if (tables < usedTable) throw new HttpError(409, `${usedTable}-р ширээнд сугалаа авсан хүн байгаа тул ширээг цөөлөх боломжгүй.`)
    for (const member of db.prepare('SELECT m.*, t.number FROM members m LEFT JOIN tickets t ON t.member_id = m.id').all()) {
      if (keys.has(member.name_key)) continue
      if (member.number) throw new HttpError(409, `${member.name} сугалаа авсан тул жагсаалтаас хасах боломжгүй.`)
      db.prepare('DELETE FROM members WHERE id = ?').run(member.id)
    }
    const save = db.prepare(
      'INSERT INTO members (name, name_key, table_no) VALUES (?, ?, ?) ON CONFLICT (name_key) DO UPDATE SET name = excluded.name, table_no = excluded.table_no',
    )
    for (const m of list) {
      const ticket = db.prepare('SELECT t.table_no FROM tickets t JOIN members m ON m.id = t.member_id WHERE m.name_key = ?').get(keyOf(m.name))
      if (ticket && m.table !== null && ticket.table_no !== m.table) {
        throw new HttpError(409, `${m.name} ${ticket.table_no}-р ширээнд сугалаа авсан тул ширээг нь солих боломжгүй. Эхлээд дугаарыг нь цуцална уу.`)
      }
      save.run(m.name, keyOf(m.name), m.table)
    }
    saveSetting('lottery_tables', String(tables))
    saveSetting('lottery_imposter', texts[0])
    saveSetting('lottery_greeting', texts[1])
  }

  function saveTeams(teams) {
    // “Д. Сараа”, “Д.Сараа” хоёрыг нэг хүн гэж үзнэ
    const squash = (value) => keyOf(value).replace(/\s/g, '')
    const members = new Map(db.prepare('SELECT id, name FROM members').all().map((m) => [squash(m.name), m]))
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
    db.prepare('UPDATE members SET team = NULL').run()
    const update = db.prepare('UPDATE members SET team = ? WHERE id = ?')
    for (const [id, team] of assignments) update.run(team, id)
  }

  // ---------- Гишүүд, багийн JSON файл ----------
  /** Гишүүд, баг, ширээ, сугалааны тохиргоог файлд бичнэ */
  function writeRoster() {
    if (!rosterPath) return
    const members = db.prepare('SELECT name, table_no AS "table", team FROM members ORDER BY id').all()
    writeFileSync(rosterPath, JSON.stringify({ ...lotterySettings(), members }, null, 2) + '\n')
  }

  /** Файл байвал түүнээс оруулна, байхгүй бол одоогийн өгөгдлөөс үүсгэнэ */
  function loadRoster() {
    if (!rosterPath) return
    if (!existsSync(rosterPath)) return writeRoster()
    try {
      const roster = JSON.parse(readFileSync(rosterPath, 'utf8'))
      if (!Array.isArray(roster?.members)) throw new Error('“members” жагсаалт алга.')
      transaction(() => {
        saveLottery(roster)
        saveTeams(roster.members.filter((m) => m?.team).map((m) => ({ name: m.team, members: [m.name] })))
      })
    } catch (error) {
      // Файл алдаатай байсан ч үдэшлэг зогсохгүй: өмнөх өгөгдлөөр ажиллана
      console.error(`${rosterPath} файлыг оруулж чадсангүй, өмнөх өгөгдлөөр ажиллана: ${error.message}`)
    }
  }
  loadRoster()

  /** Хүрдэн дээрх хүмүүс: сугалаа авсан, тохиргооноос хамаарч өмнө тодорсон хүнгүй */
  const removesWinners = () => setting('draw_remove', '1') === '1'
  const drawPool = () =>
    db
      .prepare(
        `SELECT t.number, m.name, t.table_no FROM tickets t JOIN members m ON m.id = t.member_id
         ${removesWinners() ? 'WHERE t.number NOT IN (SELECT number FROM draws)' : ''} ORDER BY t.number`,
      )
      .all()
  const drawState = () => {
    const latest = db.prepare('SELECT * FROM draws ORDER BY id DESC LIMIT 1').get()
    return {
      spinMs: SPIN_MS,
      removeWinners: removesWinners(),
      pool: drawPool().map((t) => t.number),
      current: latest && {
        id: latest.id,
        number: latest.number,
        name: latest.name,
        table: latest.table_no,
        segments: JSON.parse(latest.segments),
        ageMs: Date.now() - latest.created_at,
      },
      winners: db.prepare('SELECT id, number, name, table_no AS "table" FROM draws ORDER BY id').all(),
    }
  }

  /** Хавтсан дахь бичлэгүүдээс ижил нэртэй нь ороогүйг нэмнэ */
  function loadVideos() {
    if (!videosDir || !existsSync(videosDir)) return
    const known = new Set(db.prepare('SELECT name FROM videos').all().map((v) => keyOf(v.name)))
    for (const source of readdirSync(videosDir).sort()) {
      const { name: fileName, ext } = parse(source)
      const name = clean(fileName)
      if (!['.mp4', '.webm'].includes(ext.toLowerCase()) || known.has(keyOf(name))) continue
      const file = `${randomBytes(12).toString('hex')}${ext.toLowerCase()}`
      copyFileSync(join(videosDir, source), join(imagesDir, file))
      db.prepare('INSERT INTO videos (name, file) VALUES (?, ?)').run(name, file)
    }
  }
  loadVideos()

  const dubState = () => {
    const videos = db.prepare('SELECT id, name, file FROM videos ORDER BY id').all()
    const selected = videos.find((v) => v.id === Number(setting('dub_video', '0'))) ?? videos[0]
    return {
      videos: videos.map((v) => ({ id: v.id, name: v.name, url: `/images/${v.file}` })),
      videoId: selected?.id ?? null,
      playing: setting('dub_playing', '') === '1',
      muted: setting('dub_muted', '1') === '1',
      run: Number(setting('dub_run', '0')), // өсөх бүрд тайзны дэлгэц бичлэгийг эхнээс нь тоглуулна
    }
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
  const voterOf = (req) =>
    db
      .prepare('SELECT v.*, m.team FROM voters v LEFT JOIN members m ON m.id = v.member_id WHERE v.token = ?')
      .get(readCookie(req, 'voter') ?? '')
  /** Багтай хүн өөрийн багийн хүнд санал өгөхгүй. Баггүй хүн хэнд ч өгнө. */
  const isOwnTeam = (voter, option) => Boolean(voter.team && option.team && keyOf(voter.team) === keyOf(option.team))

  const voterState = (voter) => {
    const pending = db
      .prepare(
        `SELECT id, text FROM questions
         WHERE is_open = 1 AND id NOT IN (SELECT question_id FROM answers WHERE voter_id = ?) ORDER BY id`,
      )
      .all(voter.id)
      .map((q) => ({
        ...q,
        options: optionsOf(q.id).map((o) => ({ id: o.id, text: o.text, isOwnTeam: isOwnTeam(voter, o) })),
      }))
      // Бүх хариулт нь өөрийн багийнх бол санал өгөх боломжгүй тул алгасна
      .filter((q) => !q.options.length || q.options.some((o) => !o.isOwnTeam))
    const answered = db.prepare('SELECT COUNT(*) AS n FROM answers WHERE voter_id = ?').get(voter.id).n
    return { name: voter.name, answered, pending }
  }

  // Хүмүүсийн жагсаалт байвал нэрээ сонгоно, үгүй бол бичнэ
  const unjoinedMembers = () =>
    db.prepare('SELECT id, name FROM members WHERE id NOT IN (SELECT member_id FROM voters WHERE member_id IS NOT NULL) ORDER BY id').all()

  /** Шинэ санал өгөгч бүртгэнэ. Нэр өөр утаснаас бүртгэгдсэн бол null. */
  const addVoter = (req, res, name, memberId) => {
    const token = randomBytes(24).toString('hex')
    const { changes } = db
      .prepare('INSERT OR IGNORE INTO voters (name, name_key, token, member_id) VALUES (?, ?, ?, ?)')
      .run(name, keyOf(name), token, memberId)
    if (!changes) return null
    setCookie(req, res, 'voter', token)
    return voterOf({ headers: { cookie: `voter=${token}` } })
  }

  app.get('/api/me', (req, res) => {
    let voter = voterOf(req)
    // Энэ утсаар сугалаа авсан бол тэр нэрээр шууд нэвтэрнэ, дахин нэр сонгуулахгүй
    const ticket = !voter && ticketOf(req)
    if (ticket) voter = addVoter(req, res, ticket.name, ticket.member_id)
    res.json(voter ? voterState(voter) : { name: null, members: unjoinedMembers() })
  })

  app.post('/api/join', (req, res) => {
    const existing = voterOf(req)
    if (existing) return res.json(voterState(existing))
    const hasMembers = Boolean(db.prepare('SELECT 1 FROM members').get())
    const member = hasMembers && db.prepare('SELECT * FROM members WHERE id = ?').get(Number(req.body?.memberId) || 0)
    if (hasMembers && !member) throw new HttpError(400, 'Нэрээ сонгоно уу.')
    const name = member ? member.name : clean(req.body?.name)
    if (name.length < 2) throw new HttpError(400, 'Нэрээ бичнэ үү.')
    if (name.length > 50) throw new HttpError(400, 'Нэр 50 тэмдэгтээс урт байна.')
    const voter = addVoter(req, res, name, member ? member.id : null)
    if (!voter) {
      throw new HttpError(409, member
        ? `${name} нэрээр өөр утаснаас бүртгүүлсэн байна. Буруу бол зохион байгуулагчид хандана уу.`
        : `“${name}” нэр бүртгэгдсэн байна. Овгийнхоо эхний үсгийг нэмж бичнэ үү.`)
    }
    res.json(voterState(voter))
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
      const option = options.find((o) => o.id === req.body.optionId)
      if (!option) throw new HttpError(400, 'Хариултаа сонгоно уу.')
      if (isOwnTeam(voter, option)) throw new HttpError(400, 'Өөрийн багийн хүнд санал өгөх боломжгүй.')
      optionId = option.id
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

  app.get('/api/lottery', (req, res) => {
    const ticket = ticketOf(req)
    if (ticket) return res.json({ ticket: ticketView(ticket) })
    const members = db.prepare('SELECT id, name, table_no AS "table" FROM members WHERE id NOT IN (SELECT member_id FROM tickets) ORDER BY id').all()
    res.json({ ticket: null, members, tables: lotterySettings().tables })
  })

  app.post('/api/lottery', (req, res) => {
    let ticket = ticketOf(req)
    if (!ticket) {
      const token = transaction(() => drawTicket(Number(req.body?.memberId), req.body?.table))
      setCookie(req, res, 'ticket', token)
      ticket = db.prepare('SELECT t.*, m.name FROM tickets t JOIN members m ON m.id = t.member_id WHERE t.token = ?').get(token)
    }
    res.json({ ticket: ticketView(ticket) })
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
  const qrCodes = new Map() // тайзны дэлгэц секунд тутам асуудаг тул дахин зурахгүй
  const qrOf = async (url) => {
    if (!qrCodes.has(url)) qrCodes.set(url, await QRCode.toDataURL(url, { width: 800, margin: 2 }))
    return qrCodes.get(url)
  }

  // Тайзны дэлгэц төлөвөө асуух бүрдээ дуу нь бэлэн эсэхээ мэдэгдэнэ
  let stage = { sound: null, seenAt: 0 }
  let soundTests = 0

  admin.get('/state', async (req, res) => {
    if (['ready', 'locked'].includes(req.query.sound)) stage = { sound: req.query.sound, seenAt: Date.now() }
    const url = voteUrl(req)
    const lotteryUrl = `${url.replace(/\/+$/, '')}/lottery`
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
      qr: await qrOf(url),
      lottery: {
        url: lotteryUrl,
        qr: await qrOf(lotteryUrl),
        ...lotterySettings(),
        members: db
          .prepare(
            `SELECT m.id, m.name, m.table_no AS assignedTable, m.team, t.number, t.table_no AS "table", t.is_imposter AS isImposter
             FROM members m LEFT JOIN tickets t ON t.member_id = m.id ORDER BY m.id`,
          )
          .all()
          .map((m) => ({ ...m, isImposter: Boolean(m.isImposter) })),
      },
      questions,
      voters,
      images: images.map((i) => ({ id: i.id, url: `/images/${i.file}` })),
      screen: {
        mode: screenMode(),
        questionId: selected('screen_question'),
      },
      draw: drawState(),
      dub: dubState(),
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
  // Өмнөх хувилбарт байсан “Сугалаа” горим одоо тусдаа дэлгэц болсон
  const screenMode = () => (SCREEN_MODES.includes(setting('screen_mode', 'images')) ? setting('screen_mode', 'images') : 'images')
  const finalQuestion = () =>
    db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(setting('final_question', '0'))) ??
    db.prepare('SELECT * FROM questions ORDER BY id LIMIT 1').get()

  admin.patch('/screen', (req, res) => {
    const { mode, questionId, revealed, playing } = req.body ?? {}
    if (mode !== undefined && !SCREEN_MODES.includes(mode)) throw new HttpError(400, 'Дэлгэцийн горим буруу байна.')
    const before = screenMode()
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
      if (before !== after) saveSetting('dub_playing', '')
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

  // Бичлэг том байдаг тул санах ойд хураахгүй, шууд диск рүү урсгана
  admin.post('/videos', async (req, res) => {
    const name = clean(req.query.name).slice(0, 100) || 'Бичлэг'
    const id = randomBytes(12).toString('hex')
    const upload = join(imagesDir, `${id}.upload`)
    try {
      await pipeline(req, createWriteStream(upload))
      const extension = await videoExtension(upload)
      if (!extension) throw new HttpError(400, 'MP4 эсвэл WEBM бичлэг оруулна уу.')
      const file = `${id}.${extension}`
      renameSync(upload, join(imagesDir, file))
      const { lastInsertRowid } = db.prepare('INSERT INTO videos (name, file) VALUES (?, ?)').run(name, file)
      res.status(201).json({ id: Number(lastInsertRowid) })
    } finally {
      rmSync(upload, { force: true })
    }
  })

  admin.delete('/videos/:id', (req, res) => {
    const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(Number(req.params.id) || 0)
    if (!video) throw new HttpError(404, 'Бичлэг олдсонгүй.')
    if (dubState().videoId === video.id) saveSetting('dub_playing', '')
    db.prepare('DELETE FROM videos WHERE id = ?').run(video.id)
    removeFile(video.file)
    res.json({ ok: true })
  })

  admin.patch('/dub', (req, res) => {
    const { videoId, playing, muted, restart } = req.body ?? {}
    const { videos, run } = dubState()
    if (!videos.length && (playing || restart)) throw new HttpError(409, 'Эхлээд бичлэг оруулна уу.')
    if (videoId !== undefined && !videos.some((v) => v.id === videoId)) throw new HttpError(404, 'Бичлэг олдсонгүй.')
    transaction(() => {
      if (muted !== undefined) saveSetting('dub_muted', muted ? '1' : '')
      if (videoId !== undefined) {
        saveSetting('dub_video', String(videoId))
        saveSetting('dub_playing', '')
      }
      if (playing !== undefined) saveSetting('dub_playing', playing ? '1' : '')
      if (restart) {
        saveSetting('dub_run', String(run + 1))
        saveSetting('dub_playing', '1')
      }
    })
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
        const update = db.prepare('UPDATE options SET image = ?, team = ? WHERE id = ?')
        options.forEach((o, i) => update.run(o.image, o.team, before[i].id))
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

  admin.put('/lottery', (req, res) => {
    transaction(() => {
      saveLottery(req.body ?? {})
      writeRoster()
    })
    res.json({ ok: true })
  })

  // Буруу нэр сонгосон хүний дугаарыг цуцалж, дахин авах боломж олгоно
  admin.delete('/lottery/tickets/:memberId', (req, res) => {
    transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE member_id = ?').get(Number(req.params.memberId) || 0)
      if (!ticket) throw new HttpError(404, 'Сугалаа олдсонгүй.')
      db.prepare('DELETE FROM tickets WHERE member_id = ?').run(ticket.member_id)
      if (ticket.is_imposter) {
        // Тухайн ширээнд дараагийн бүртгүүлэх хүн imposter болно
        const seated = db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE table_no = ?').get(ticket.table_no).n
        db.prepare('UPDATE table_slots SET slot = ? WHERE table_no = ?').run(seated + 1, ticket.table_no)
      }
    })
    res.json({ ok: true })
  })

  // Хүрд эргүүлж азтан тодруулна. Азтныг серверт сонгох тул хэдэн дэлгэц нээлттэй байсан ч ижил гарна.
  admin.post('/draws', (req, res) => {
    const winner = transaction(() => {
      const latest = db.prepare('SELECT created_at FROM draws ORDER BY id DESC LIMIT 1').get()
      if (latest && Date.now() - latest.created_at < SPIN_MS) throw new HttpError(409, 'Хүрд эргэж байна. Зогстол хүлээнэ үү.')
      const pool = drawPool()
      if (!pool.length) throw new HttpError(409, 'Тодруулах дугаар үлдээгүй байна.')
      const picked = pool[randomInt(pool.length)]
      db.prepare('INSERT INTO draws (number, name, table_no, segments, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(picked.number, picked.name, picked.table_no, JSON.stringify(pool.map((t) => t.number)), Date.now())
      saveSetting('screen_mode', 'draw')
      return picked
    })
    res.status(201).json({ number: winner.number })
  })

  admin.patch('/draws', (req, res) => {
    saveSetting('draw_remove', req.body?.removeWinners ? '1' : '')
    res.json({ ok: true })
  })

  // Азтан ирээгүй бол хасаад дахин эргүүлнэ: хассан хүн дахин хүрдэн дээр гарна
  admin.delete('/draws/:id', (req, res) => {
    db.prepare('DELETE FROM draws WHERE id = ?').run(Number(req.params.id) || 0)
    res.json({ ok: true })
  })

  admin.delete('/draws', (req, res) => {
    db.prepare('DELETE FROM draws').run()
    res.json({ ok: true })
  })

  admin.delete('/lottery/tickets', (req, res) => {
    transaction(() => {
      db.prepare('DELETE FROM draws').run()
      db.prepare('DELETE FROM tickets').run()
      db.prepare('DELETE FROM table_slots').run()
    })
    res.json({ ok: true })
  })

  admin.put('/teams', (req, res) => {
    transaction(() => {
      saveTeams(Array.isArray(req.body?.teams) ? req.body.teams : [])
      writeRoster()
    })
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
