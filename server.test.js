import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from './server.js'

const imagesDir = mkdtempSync(join(tmpdir(), 'new-year-vote-'))
let server, base
before(async () => {
  const { app } = createApp({ adminPassword: 'nuuts-ug', imagesDir })
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://localhost:${server.address().port}/api`
})
after(() => {
  server.close()
  rmSync(imagesDir, { recursive: true })
})

const opts = (...texts) => texts.map((text) => ({ text }))
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/** Өөрийн cookie-тэй нэг утас/хөтөч */
function device() {
  let cookie = ''
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { cookie, 'content-type': Buffer.isBuffer(body) ? 'image/png' : 'application/json' },
      body: Buffer.isBuffer(body) ? body : body && JSON.stringify(body),
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    return { status: res.status, body: await res.json() }
  }
}
async function adminDevice() {
  const admin = device()
  assert.equal((await admin('POST', '/admin/login', { password: 'nuuts-ug' })).status, 200)
  return admin
}

test('нууц үггүй бол удирдлага руу орохгүй', async () => {
  const guest = device()
  assert.equal((await guest('GET', '/admin/state')).status, 401)
  assert.equal((await guest('POST', '/admin/questions', { text: 'Туршилт?' })).status, 401)
  assert.equal((await guest('POST', '/admin/login', { password: 'buruu' })).status, 401)
})

test('нэг хүн асуулт бүрт нэг л удаа санал өгнө', async () => {
  const admin = await adminDevice()
  await admin('POST', '/admin/questions', { text: 'Оны шилдэг хувцас?', options: opts('Сараа', 'Болд') })
  await admin('POST', '/admin/questions', { text: 'Оны шилдэг ажилтан?', options: [] })

  const bat = device()
  const joined = await bat('POST', '/join', { name: 'Бат Эрдэнэ' })
  const [dress, employee] = joined.body.pending
  const vote = { questionId: dress.id, optionId: dress.options[0].id }
  assert.equal((await bat('POST', '/vote', vote)).status, 200)
  assert.equal((await bat('POST', '/vote', { ...vote, optionId: dress.options[1].id })).status, 409)
  const finished = await bat('POST', '/vote', { questionId: employee.id, text: 'Туяа' })
  assert.deepEqual([finished.body.answered, finished.body.pending], [2, []])

  // Ижил нэрээр өөр утаснаас, мөн нэг утаснаас өөр нэрээр орж болохгүй
  const other = device()
  assert.equal((await other('POST', '/join', { name: '  бат   ЭРДЭНЭ ' })).status, 409)
  assert.equal((await bat('POST', '/join', { name: 'Дорж' })).body.name, 'Бат Эрдэнэ')

  // Бичгийн ялгаатай ижил хариулт нэгдэнэ
  await other('POST', '/join', { name: 'Дорж' })
  await other('POST', '/vote', { questionId: employee.id, text: ' туяа ' })

  const { questions, voters } = (await admin('GET', '/admin/state')).body
  assert.deepEqual(questions[0].results, [{ text: 'Сараа', image: null, votes: 1 }, { text: 'Болд', image: null, votes: 0 }])
  assert.deepEqual(questions[1].results, [{ text: 'Туяа', image: null, votes: 2 }])

  // Санал орсон асуулт засагдахгүй; хүнийг хасвал санал нь устаж, дахин бүртгүүлж болно
  assert.equal((await admin('PUT', `/admin/questions/${dress.id}`, { text: 'Өөр?' })).status, 409)
  await admin('DELETE', `/admin/voters/${voters[0].id}`)
  assert.equal((await admin('GET', '/admin/state')).body.questions[0].total, 0)
  assert.equal((await device()('POST', '/join', { name: 'Бат Эрдэнэ' })).status, 200)
  assert.equal((await admin('DELETE', `/admin/questions/${employee.id}`)).status, 200)
})

test('хаасан асуулт, буруу хариултыг хүлээж авахгүй', async () => {
  const admin = await adminDevice()
  assert.equal((await admin('POST', '/admin/questions', { text: 'Нэг хариулттай?', options: opts('А') })).status, 400)
  assert.equal((await admin('POST', '/admin/questions', { text: 'Давхардсан?', options: opts('А', 'а') })).status, 400)
  const { id } = (await admin('POST', '/admin/questions', { text: 'Шилдэг дуу?', options: opts('А', 'Б') })).body
  assert.equal((await admin('PUT', `/admin/questions/${id}`, { text: 'Шилдэг бүжиг?', options: opts('В', 'Г') })).status, 200)

  const guest = device()
  const { pending } = (await guest('POST', '/join', { name: 'Номин' })).body
  const question = pending.find((q) => q.id === id)
  assert.deepEqual(question.options.map((o) => o.text), ['В', 'Г'])
  assert.equal((await guest('POST', '/vote', { questionId: id, optionId: 9999 })).status, 400)
  await admin('PATCH', `/admin/questions/${id}`, { isOpen: false })
  assert.equal((await guest('POST', '/vote', { questionId: id, optionId: question.options[0].id })).status, 409)
})

test('тайзны дэлгэцийг удирдлагаас солино', async () => {
  const admin = await adminDevice()
  const screen = async () => (await admin('GET', '/admin/state')).body.screen
  assert.equal((await screen()).mode, 'images')
  const { id } = (await admin('POST', '/admin/questions', { text: 'Дэлгэцийн асуулт?' })).body
  await admin('PATCH', '/admin/screen', { mode: 'vote', questionId: id })
  assert.deepEqual(await screen(), { mode: 'vote', questionId: id })
  assert.equal((await admin('PATCH', '/admin/screen', { mode: 'buruu' })).status, 400)
  await admin('DELETE', `/admin/questions/${id}`)
  assert.notEqual((await screen()).questionId, id)
  assert.equal((await device()('PATCH', '/admin/screen', { mode: 'images' })).status, 401)
})

test('зөвхөн зураг хүлээж авч, устгахад файл нь устана', async () => {
  const admin = await adminDevice()
  assert.equal((await device()('POST', '/admin/images', png)).status, 401)
  assert.equal((await admin('POST', '/admin/images', Buffer.from('<svg onload="alert(1)"/>'))).status, 400)
  assert.equal((await admin('POST', '/admin/images', Buffer.alloc(26 * 1024 * 1024))).status, 413)
  const { id } = (await admin('POST', '/admin/images', png)).body
  const [image] = (await admin('GET', '/admin/state')).body.images
  assert.equal(readdirSync(imagesDir).length, 1)
  assert.equal((await fetch(base.replace('/api', image.url))).status, 401)
  assert.equal((await admin('DELETE', `/admin/images/${id}`)).status, 200)
  assert.equal(readdirSync(imagesDir).length, 0)
})

test('эцсийн дүнг шагнал бүрээр, ялагчийг нь нууж эхэлж гаргана', async () => {
  const admin = await adminDevice()
  const state = async () => (await admin('GET', '/admin/state')).body
  for (const q of (await state()).questions) await admin('DELETE', `/admin/questions/${q.id}`)
  assert.equal((await admin('PATCH', '/admin/screen', { mode: 'final' })).status, 409)

  const { image } = (await admin('POST', '/admin/option-images', png)).body
  const body = { title: 'Шилдэг эрэгтэй', text: 'Хэн бэ?', options: [{ text: 'Бат', image }, { text: 'Дорж', image: '../vote.db' }] }
  const first = (await admin('POST', '/admin/questions', body)).body.id
  const second = (await admin('POST', '/admin/questions', { text: 'Чөлөөт?', options: [] })).body.id

  const guest = device()
  const { pending } = (await guest('POST', '/join', { name: 'Сүхээ' })).body
  assert.deepEqual(Object.keys(pending[0].options[0]), ['id', 'text'])
  await guest('POST', '/vote', { questionId: first, optionId: pending[0].options[0].id })

  await admin('PATCH', '/admin/screen', { mode: 'final' })
  let s = await state()
  assert.deepEqual(s.final, { questionId: first, revealed: false, playing: false })
  assert.equal(s.questions[0].isOpen, false)
  assert.deepEqual(s.questions[0].results, [{ text: 'Бат', image, votes: 1 }, { text: 'Дорж', image: null, votes: 0 }])

  // Аяыг тусдаа товчоор явуулж, зогсооно. Ялагч гарахад өөрөө зогсоно.
  await admin('PATCH', '/admin/screen', { playing: true })
  assert.equal((await state()).final.playing, true)
  await admin('PATCH', '/admin/screen', { playing: false })
  assert.equal((await state()).final.playing, false)
  await admin('PATCH', '/admin/screen', { playing: true })
  await admin('PATCH', '/admin/screen', { revealed: true })
  assert.equal((await state()).final.playing, false)
  await admin('PATCH', '/admin/screen', { mode: 'final' }) // давхар дарахад ялагч нуугдахгүй
  assert.equal((await state()).final.revealed, true)

  await admin('PATCH', '/admin/screen', { questionId: second })
  assert.deepEqual((await state()).final, { questionId: second, revealed: false, playing: false })
  assert.equal((await admin('PATCH', '/admin/screen', { revealed: true })).status, 409) // санал ирээгүй

  // Санал орсон ч шагналын нэр, зургийг сольж болно. Хуучин зураг нь устана.
  const newImage = (await admin('POST', '/admin/option-images', png)).body.image
  const edited = { ...body, title: 'Оны эрэгтэй', options: [{ text: 'Бат', image: newImage }, { text: 'Дорж' }] }
  assert.equal((await admin('PUT', `/admin/questions/${first}`, edited)).status, 200)
  assert.equal((await admin('PUT', `/admin/questions/${first}`, { ...edited, text: 'Өөр?' })).status, 409)
  s = await state()
  assert.deepEqual([s.questions[0].title, s.questions[0].total], ['Оны эрэгтэй', 1])
  assert.deepEqual(readdirSync(imagesDir), [newImage])
})

test('ая оруулах, солих, хасах', async () => {
  const admin = await adminDevice()
  const music = async () => (await admin('GET', '/admin/state')).body.music
  const audioFiles = () => readdirSync(imagesDir).filter((f) => f.endsWith('.mp3')).length
  assert.equal((await admin('POST', '/admin/music', png)).status, 400)
  await admin('POST', '/admin/music', Buffer.from('ID3 test'))
  await admin('POST', '/admin/music', Buffer.from('ID3 test 2'))
  assert.match(await music(), /^\/images\/[0-9a-f]{24}\.mp3$/)
  assert.equal(audioFiles(), 1)
  await admin('DELETE', '/admin/music')
  assert.equal(await music(), '')
  assert.equal(audioFiles(), 0)
})

test('дууг удирдлагаас тохируулж, тайзны дэлгэцийн төлөвийг харна', async () => {
  const admin = await adminDevice()
  const sound = async (query = '') => (await admin('GET', `/admin/state${query}`)).body.sound
  assert.deepEqual(await sound(), { volume: 80, tests: 0, stage: 'closed' })
  await admin('PATCH', '/admin/sound', { volume: 0 })
  assert.equal((await admin('PATCH', '/admin/sound', { volume: 101 })).status, 400)
  await admin('POST', '/admin/sound/test')
  await sound('?sound=locked')
  assert.deepEqual(await sound(), { volume: 0, tests: 1, stage: 'locked' })
})

test('өмнөх хувилбарын өгөгдлийн санг хэвээр нь нээнэ', () => {
  const dbPath = join(imagesDir, 'old.db')
  const old = new DatabaseSync(dbPath)
  old.exec(`
    CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, is_open INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE options (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL, text TEXT NOT NULL);
    INSERT INTO questions (text) VALUES ('Хуучин асуулт');
  `)
  old.close()
  createApp({ dbPath, imagesDir })
  createApp({ dbPath, imagesDir }) // дахин асаахад багана давхардахгүй
  const db = new DatabaseSync(dbPath)
  assert.deepEqual({ ...db.prepare('SELECT text, title FROM questions').get() }, { text: 'Хуучин асуулт', title: null })
  db.close()
})
