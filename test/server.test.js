import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.js'

const imagesDir = mkdtempSync(join(tmpdir(), 'new-year-vote-'))
const dbDir = mkdtempSync(join(tmpdir(), 'new-year-vote-db-'))
let dbCount = 0
const tempDb = () => join(dbDir, `${++dbCount}.db`)
let server, base
before(async () => {
  const { app } = await createApp({ adminPassword: 'nuuts-ug', imagesDir, dbPath: tempDb() })
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://localhost:${server.address().port}/api`
})
after(() => {
  server.close()
  rmSync(imagesDir, { recursive: true })
  rmSync(dbDir, { recursive: true })
})

const opts = (...texts) => texts.map((text) => ({ text }))
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/** Өөрийн cookie-тэй нэг утас/хөтөч */
function device() {
  const cookies = {}
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '), 'content-type': Buffer.isBuffer(body) ? 'image/png' : 'application/json' },
      body: Buffer.isBuffer(body) ? body : body && JSON.stringify(body),
    })
    for (const set of res.headers.getSetCookie()) {
      const [k, v] = set.split(';')[0].split('=')
      cookies[k] = v
    }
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
  const [saraa, bold] = dress.options.map((o) => o.id)
  assert.deepEqual(questions[0].results, [{ id: saraa, text: 'Сараа', image: null, team: null, votes: 1 }, { id: bold, text: 'Болд', image: null, team: null, votes: 0 }])
  assert.deepEqual(questions[1].results, [{ text: 'Туяа', image: null, votes: 2 }])

  // Санал орсны дараа бичгийг засахад санал хэвээр үлдэнэ. Санал авсан хариултыг хасах, төрлийг солихыг зөвшөөрөхгүй.
  const edit = async (id, options, text = 'Оны хувцас?') => (await admin('PUT', `/admin/questions/${id}`, { text, options })).status
  assert.equal(await edit(dress.id, []), 409)
  assert.equal(await edit(dress.id, [{ id: bold, text: 'Болд' }, { text: 'Туяа' }]), 409)
  assert.equal(await edit(employee.id, opts('А', 'Б')), 409)
  assert.equal(await edit(dress.id, [{ id: saraa, text: 'Д.Сараа' }, { text: 'Туяа' }]), 200)
  const edited = (await admin('GET', '/admin/state')).body.questions[0]
  assert.equal(edited.text, 'Оны хувцас?')
  assert.deepEqual(edited.results.map((o) => [o.text, o.votes]), [['Д.Сараа', 1], ['Туяа', 0]])

  // Хүнийг хасвал санал нь устаж, дахин бүртгүүлж болно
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
  const quiz = { quizStep: 0, quizRevealed: false, quizPlaying: false, quizRun: 0 }
  assert.equal((await screen()).mode, 'images')
  const { id } = (await admin('POST', '/admin/questions', { text: 'Дэлгэцийн асуулт?' })).body
  await admin('PATCH', '/admin/screen', { mode: 'vote', questionId: id })
  assert.deepEqual(await screen(), { mode: 'vote', questionId: id, backdrop: 'slides', ...quiz, imageId: null })
  assert.equal((await admin('PATCH', '/admin/screen', { mode: 'buruu' })).status, 400)
  // “Зураг” хэсэгт тайзан дээр зураг, Artist, Party-ийн аль нь гарахыг сонгоно
  await admin('PATCH', '/admin/screen', { mode: 'images', backdrop: 'artist' })
  assert.deepEqual(await screen(), { mode: 'images', questionId: id, backdrop: 'artist', ...quiz, imageId: null })
  await admin('PATCH', '/admin/screen', { backdrop: 'nashatech' })
  assert.equal((await screen()).backdrop, 'nashatech')
  await admin('PATCH', '/admin/screen', { backdrop: 'ball' })
  assert.equal((await screen()).backdrop, 'ball')
  assert.equal((await admin('PATCH', '/admin/screen', { backdrop: 'disco' })).status, 400)
  await admin('PATCH', '/admin/screen', { backdrop: 'slides' })
  // Game 1: асуулт бүр цаг нь зогссон, хариулт нь нуугдсан эхэлнэ
  await admin('PATCH', '/admin/screen', { mode: 'game1', quizStep: 2 })
  assert.equal((await screen()).quizStep, 2)
  const quizState = async () => {
    const { quizStep, quizRevealed, quizPlaying, quizRun } = await screen()
    return [quizStep, quizRevealed, quizPlaying, quizRun]
  }
  await admin('PATCH', '/admin/screen', { quizPlaying: true })
  await admin('PATCH', '/admin/screen', { quizRevealed: true })
  assert.deepEqual(await quizState(), [2, true, true, 0])
  await admin('PATCH', '/admin/screen', { quizPlaying: false })
  await admin('PATCH', '/admin/screen', { quizRestart: true })
  assert.deepEqual(await quizState(), [2, true, true, 1])
  await admin('PATCH', '/admin/screen', { quizStep: 25 })
  assert.deepEqual(await quizState(), [25, false, false, 1])
  // Өөр хэсэгт шилжихэд цаг зогсоно, асуулт хэвээр үлдэнэ
  await admin('PATCH', '/admin/screen', { quizPlaying: true })
  await admin('PATCH', '/admin/screen', { mode: 'images' })
  assert.deepEqual(await quizState(), [25, false, false, 1])
  assert.equal((await admin('PATCH', '/admin/screen', { quizStep: -1 })).status, 400)
  assert.equal((await admin('PATCH', '/admin/screen', { quizStep: 1.5 })).status, 400)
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

test('тайзны дэлгэцийг хөтөлбөрийн бүх хэсэг рүү шилжүүлнэ', async () => {
  const admin = await adminDevice()
  for (const mode of ['images', 'game1', 'vote', 'dub', 'game3', 'hero', 'draw']) {
    assert.equal((await admin('PATCH', '/admin/screen', { mode })).status, 200)
    assert.equal((await admin('GET', '/admin/state')).body.screen.mode, mode)
  }
  assert.equal((await admin('PATCH', '/admin/screen', { mode: 'game4' })).status, 400)
})

test('удирдлагаас сонгосон нууц агентууд нэг нэгээр нь илчлэгдэнэ', async () => {
  const admin = await adminDevice()
  const state = async () => (await admin('GET', '/admin/state')).body
  const agents = async () => (await state()).agents
  const save = (...list) => admin('PUT', '/admin/agents', { agents: list })
  const goTo = async (agentStep) => (await admin('PATCH', '/admin/screen', { agentStep })).status
  const enter = async () => {
    await admin('PATCH', '/admin/screen', { mode: 'images' })
    await admin('PATCH', '/admin/screen', { mode: 'hero' })
  }
  await enter()
  assert.deepEqual(await agents(), { list: [], step: 0, lastStep: 0 })
  assert.equal(await goTo(1), 400)

  const people = ['Агент А', 'Агент Б', 'Зочин В', 'Зочин Г'].map((name, i) => ({ name, table: (i % 2) + 1 }))
  await admin('PUT', '/admin/lottery', { tables: 2, agentText: 'Нууц', greeting: 'Мэнд', members: people })
  const [a, b, guest] = (await state()).lottery.members
  const { image } = (await admin('POST', '/admin/option-images', png)).body
  assert.equal((await save({ id: 999_999 })).status, 400)
  assert.equal((await save({ id: a.id }, { id: a.id })).status, 400)
  assert.equal((await save({ id: b.id, image: '../vote.db' }, { id: a.id, image })).status, 200)
  assert.deepEqual((await agents()).list, [
    { id: a.id, name: 'Агент А', table: 1, image },
    { id: b.id, name: 'Агент Б', table: 2, image: null },
  ])

  // Зөвхөн сонгосон хүний карт дээр гарна
  const phone = device()
  const card = (await phone('POST', '/lottery', { memberId: a.id })).body.ticket
  assert.deepEqual([card.isAgent, card.text], [true, 'Нууц'])
  assert.deepEqual((await phone('GET', '/lottery')).body.ticket, card)
  const other = (await device()('POST', '/lottery', { memberId: guest.id })).body.ticket
  assert.deepEqual([other.isAgent, other.text], [false, 'Мэнд'])

  // Хоёр агент, дараа нь бүгд хамт
  for (const step of [1, 2, 3]) {
    assert.equal(await goTo(step), 200)
    assert.equal((await agents()).step, step)
  }
  assert.equal(await goTo(4), 400)
  await enter()
  assert.equal((await agents()).step, 0)

  // Туршилтын сугалааг цэвэрлэхэд сонгосон агентууд үлдэнэ
  await admin('DELETE', '/admin/lottery/tickets')
  assert.equal((await agents()).list.length, 2)
  const without = people.filter((p) => p.name !== 'Агент А')
  assert.equal((await admin('PUT', '/admin/lottery', { tables: 2, agentText: 'Нууц', greeting: 'Мэнд', members: without })).status, 409)
  await save({ id: b.id })
  assert.equal(readdirSync(imagesDir).includes(image), false)
  await save()
  await admin('PUT', '/admin/lottery', { tables: 5, agentText: 'Нууц', greeting: 'Мэнд', members: [] })
  await admin('PATCH', '/admin/screen', { mode: 'images' })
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
  assert.deepEqual(Object.keys(pending[0].options[0]), ['id', 'text', 'isOwnTeam'])
  await guest('POST', '/vote', { questionId: first, optionId: pending[0].options[0].id })

  await admin('PATCH', '/admin/screen', { mode: 'final' })
  let s = await state()
  assert.deepEqual(s.final, { questionId: first, started: false, revealed: false, place: null, playing: false })
  assert.equal(s.questions[0].isOpen, false)
  const [bat, dorj] = pending[0].options.map((o) => o.id)
  assert.deepEqual(s.questions[0].results, [{ id: bat, text: 'Бат', image, team: null, votes: 1 }, { id: dorj, text: 'Дорж', image: null, team: null, votes: 0 }])

  // Эхлээд шагналын нэр гарна, “Эхлэх” дарахад нэр дэвшигчид танилцуулагдана
  await admin('PATCH', '/admin/screen', { started: true })
  assert.equal((await state()).final.started, true)
  await admin('PATCH', '/admin/screen', { mode: 'final' }) // давхар дарахад эхнээс нь эхлэхгүй
  assert.equal((await state()).final.started, true)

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
  // Дараагийн шагнал дахин нэрээсээ эхэлнэ
  assert.deepEqual((await state()).final, { questionId: second, started: false, revealed: false, place: null, playing: false })
  assert.equal((await admin('PATCH', '/admin/screen', { revealed: true })).status, 409) // санал ирээгүй

  // Санал орсон ч шагналын нэр, зургийг сольж болно. Хуучин зураг нь устана.
  const newImage = (await admin('POST', '/admin/option-images', png)).body.image
  const edited = { ...body, title: 'Оны эрэгтэй', options: [{ id: bat, text: 'Бат', image: newImage }, { id: dorj, text: 'Дорж' }] }
  assert.equal((await admin('PUT', `/admin/questions/${first}`, edited)).status, 200)
  s = await state()
  assert.deepEqual([s.questions[0].title, s.questions[0].total], ['Оны эрэгтэй', 1])
  assert.deepEqual(readdirSync(imagesDir), [newImage])
})

test('шилдэг киноны 3, 2, 1-р байрыг нэг нэгээр зарлана', async () => {
  const admin = await adminDevice()
  const state = async () => (await admin('GET', '/admin/state')).body
  const announce = async (place) => (await admin('PATCH', '/admin/screen', { place })).status
  const body = { title: 'Шилдэг кино', text: 'Аль кино?', options: opts('А', 'Б', 'В') }
  const { id } = (await admin('POST', '/admin/questions', { ...body, isPodium: true })).body
  const plain = (await admin('POST', '/admin/questions', { ...body, title: 'Шилдэг дүр' })).body.id
  const podiumOf = async (questionId) => (await state()).questions.find((q) => q.id === questionId).isPodium
  assert.deepEqual([await podiumOf(id), await podiumOf(plain)], [true, false])

  await admin('PATCH', '/admin/screen', { mode: 'final', questionId: id })
  assert.equal(await announce(3), 409) // санал ирээгүй
  await admin('PATCH', `/admin/questions/${id}`, { isOpen: true })
  const guest = device()
  const { pending } = (await guest('POST', '/join', { name: 'Кино үзэгч' })).body
  await guest('POST', '/vote', { questionId: id, optionId: pending.find((q) => q.id === id).options[0].id })

  await admin('PATCH', '/admin/screen', { started: true })
  assert.equal(await announce(4), 400)
  for (const [place, revealed] of [[3, false], [2, false], [1, true]]) {
    await admin('PATCH', '/admin/screen', { playing: true })
    assert.equal(await announce(place), 200)
    assert.deepEqual((await state()).final, { questionId: id, started: true, revealed, place, playing: false })
  }
  assert.equal(await announce(2), 409) // зарласан байр руу буцахгүй

  await admin('PATCH', '/admin/screen', { questionId: plain })
  assert.equal((await state()).final.place, null)
  assert.equal(await announce(3), 400)
  await admin('PUT', `/admin/questions/${id}`, { ...body, isPodium: false, options: (await state()).questions.find((q) => q.id === id).results })
  assert.equal(await podiumOf(id), false)
  for (const questionId of [id, plain]) await admin('DELETE', `/admin/questions/${questionId}`)
  await admin('PATCH', '/admin/screen', { mode: 'images' })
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

test('нууц агентын ая эцсийн дүнгийн аянаас тусдаа', async () => {
  const admin = await adminDevice()
  const state = async () => (await admin('GET', '/admin/state')).body
  assert.equal((await state()).agentMusic, '')
  await admin('POST', '/admin/agent-music', Buffer.from('ID3 agent'))
  assert.match((await state()).agentMusic, /^\/images\/[0-9a-f]{24}\.mp3$/)
  assert.equal((await state()).music, '')
  await admin('DELETE', '/admin/agent-music')
  assert.equal((await state()).agentMusic, '')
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

test('өмнөх хувилбарын өгөгдлийн санг хэвээр нь нээнэ', async () => {
  const dbPath = join(imagesDir, 'old.db')
  const old = new DatabaseSync(dbPath)
  old.exec(`
    CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, is_open INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE options (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL, text TEXT NOT NULL);
    INSERT INTO questions (text) VALUES ('Хуучин асуулт');
  `)
  old.close()
  await createApp({ dbPath, imagesDir })
  await createApp({ dbPath, imagesDir }) // дахин асаахад багана давхардахгүй
  const db = new DatabaseSync(dbPath)
  assert.deepEqual({ ...db.prepare('SELECT text, title FROM questions').get() }, { text: 'Хуучин асуулт', title: null })
  db.close()
})

test('сугалаа: хүн бүр нэг дугаар авч, нууц агент картаараа мэднэ', async () => {
  const admin = await adminDevice()
  const names = Array.from({ length: 12 }, (_, i) => ({ name: `Гишүүн ${i + 1}`, table: null }))
  const settings = { members: names, tables: 3, agentText: 'Нууцаа хадгал', greeting: 'Шинэ оны мэнд' }
  assert.equal((await admin('PUT', '/admin/lottery', { ...settings, tables: 0 })).status, 400)
  assert.equal((await admin('PUT', '/admin/lottery', { ...settings, members: [{ name: 'Бат' }, { name: ' бат ' }] })).status, 400)
  assert.equal((await admin('PUT', '/admin/lottery', { ...settings, members: [{ name: 'Бат', table: 4 }] })).status, 400)
  assert.equal((await admin('PUT', '/admin/lottery', settings)).status, 200)

  const chosen = (await admin('GET', '/admin/state')).body.lottery.members[4]
  await admin('PUT', '/admin/agents', { agents: [{ id: chosen.id }] })

  const first = device()
  const open = await first('GET', '/lottery')
  assert.equal(open.body.tables, 3)
  assert.equal(open.body.members.length, 12)
  const [one] = open.body.members
  assert.equal((await first('POST', '/lottery', { memberId: one.id, table: 4 })).status, 400)
  const drawn = (await first('POST', '/lottery', { memberId: one.id, table: 1 })).body.ticket
  assert.equal(drawn.name, 'Гишүүн 1')
  // Дахин дарахад эсвэл хуудсаа нээхэд мөн л тэр дугаар
  assert.deepEqual((await first('POST', '/lottery', { memberId: open.body.members[1].id, table: 2 })).body.ticket, drawn)
  assert.deepEqual((await first('GET', '/lottery')).body.ticket, drawn)
  // Өөр утаснаас тэр нэрийг авч чадахгүй, жагсаалтад ч гарахгүй
  const other = device()
  assert.equal((await other('POST', '/lottery', { memberId: one.id, table: 1 })).status, 409)
  assert.equal((await other('GET', '/lottery')).body.members.length, 11)

  const tickets = [drawn]
  for (const [i, member] of open.body.members.slice(1).entries()) {
    tickets.push((await device()('POST', '/lottery', { memberId: member.id, table: ((i + 1) % 3) + 1 })).body.ticket)
  }
  assert.deepEqual(tickets.map((t) => t.number).sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i + 1))
  assert.deepEqual(tickets.filter((t) => t.isAgent).map((t) => t.name), [chosen.name])
  assert.ok(tickets.every((t) => t.text === (t.isAgent ? 'Нууцаа хадгал' : 'Шинэ оны мэнд')))
  await admin('PUT', '/admin/agents', { agents: [] })

  // Сугалаа авсан хүнийг хасах, ширээг цөөлөх боломжгүй
  assert.equal((await admin('PUT', '/admin/lottery', { ...settings, members: names.slice(1) })).status, 409)
  assert.equal((await admin('PUT', '/admin/lottery', { ...settings, tables: 2 })).status, 409)

  // Дугаарыг нь цуцалбал дахин авч болно
  const state = async () => (await admin('GET', '/admin/state')).body.lottery
  assert.equal((await admin('DELETE', `/admin/lottery/tickets/${chosen.id}`)).status, 200)
  assert.equal((await admin('DELETE', `/admin/lottery/tickets/${chosen.id}`)).status, 404)
  assert.equal((await device()('POST', '/lottery', { memberId: chosen.id, table: 2 })).status, 200)

  await admin('DELETE', '/admin/lottery/tickets')
  assert.ok((await state()).members.every((m) => m.number === null))
  assert.equal((await first('GET', '/lottery')).body.ticket, null)

  // Ширээ хуваарилсан хүн сонгосон ширээнээс үл хамааран өөрийн ширээнд сууна
  const seated = names.map((m, i) => ({ ...m, table: (i % 3) + 1 }))
  await admin('PUT', '/admin/lottery', { ...settings, members: seated })
  const listed = (await first('GET', '/lottery')).body.members
  assert.deepEqual(listed.slice(0, 3).map((m) => m.table), [1, 2, 3])
  const second = listed[1]
  assert.equal((await device()('POST', '/lottery', { memberId: second.id })).body.ticket.table, 2)
  assert.equal((await device()('POST', '/lottery', { memberId: listed[2].id, table: 1 })).body.ticket.table, 3)
  // Сугалаа авсан хүний ширээг солихгүй
  const moved = seated.map((m, i) => (i === 1 ? { ...m, table: 1 } : m))
  assert.equal((await admin('PUT', '/admin/lottery', { ...settings, members: moved })).status, 409)
})

test('сугалаа тайзны дэлгэцийн горим биш, тусдаа дэлгэцтэй', async () => {
  const admin = await adminDevice()
  assert.equal((await admin('PATCH', '/admin/screen', { mode: 'lottery' })).status, 400)
})

test('хүрдээр азтан тодруулахад нэг хүн хоёр удаа тодрохгүй', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const admin = await adminDevice()
  const settings = { tables: 2, agentText: 'Нууц', greeting: 'Мэнд' }
  await admin('DELETE', '/admin/lottery/tickets')
  await admin('PUT', '/admin/lottery', { ...settings, members: ['Ану', 'Болд', 'Цэцэг'].map((name) => ({ name, table: 1 })) })
  const draw = async () => (await admin('GET', '/admin/state')).body.draw
  assert.equal((await admin('POST', '/admin/draws')).status, 409) // сугалаа авсан хүн алга

  for (const m of (await device()('GET', '/lottery')).body.members) await device()('POST', '/lottery', { memberId: m.id })
  assert.equal((await draw()).pool.length, 3)

  const first = await admin('POST', '/admin/draws')
  assert.equal(first.status, 201)
  // Эргэж байх үед дахин эргүүлэхгүй
  assert.equal((await admin('POST', '/admin/draws')).status, 409)
  const state = await draw()
  assert.equal(state.current.number, first.body.number)
  assert.equal(state.current.segments.length, 3)
  assert.ok(state.current.segments.includes(first.body.number))
  assert.equal((await admin('GET', '/admin/state')).body.screen.mode, 'draw')

  const numbers = [first.body.number]
  for (let i = 0; i < 2; i++) {
    t.mock.timers.tick(state.spinMs)
    numbers.push((await admin('POST', '/admin/draws')).body.number)
  }
  assert.equal(new Set(numbers).size, 3)
  t.mock.timers.tick(state.spinMs)
  assert.equal((await admin('POST', '/admin/draws')).status, 409) // бүгд тодорсон

  // Азтныг хасвал дахин хүрдэн дээр гарна
  const [removed] = (await draw()).winners
  await admin('DELETE', `/admin/draws/${removed.id}`)
  assert.deepEqual((await draw()).pool, [removed.number])
  await admin('DELETE', '/admin/draws')
  assert.equal((await draw()).winners.length, 0)

  // Тодорсон хүнийг хасахгүй бол хүрдэн дээр үлдэж, дахин дахин эргүүлж болно
  await admin('PATCH', '/admin/draws', { removeWinners: false })
  for (let i = 0; i < 5; i++) {
    t.mock.timers.tick(state.spinMs)
    assert.equal((await admin('POST', '/admin/draws')).status, 201)
  }
  const kept = await draw()
  assert.equal(kept.removeWinners, false)
  assert.equal(kept.pool.length, 3)
  assert.equal(kept.winners.length, 5)
  await admin('PATCH', '/admin/draws', { removeWinners: true })
  assert.equal((await draw()).removeWinners, true)
})

test('холиход дугаарын дараалал солигдож, холиж байх үед эргүүлэхгүй', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const admin = await adminDevice()
  await admin('DELETE', '/admin/lottery/tickets')
  await admin('PUT', '/admin/lottery', {
    tables: 2, agentText: 'Нууц', greeting: 'Мэнд',
    members: Array.from({ length: 12 }, (_, i) => ({ name: `Холих ${i + 1}`, table: 1 })),
  })
  for (const m of (await device()('GET', '/lottery')).body.members) await device()('POST', '/lottery', { memberId: m.id })
  const draw = async () => (await admin('GET', '/admin/state')).body.draw
  const before = await draw()
  assert.deepEqual(before.pool, [...before.pool].sort((a, b) => a - b))
  assert.equal(before.shuffling, false)

  assert.equal((await admin('PUT', '/admin/draws/shuffle', { active: true })).status, 200)
  assert.equal((await draw()).shuffling, true)
  assert.equal((await admin('GET', '/admin/state')).body.screen.mode, 'draw')
  assert.equal((await admin('POST', '/admin/draws')).status, 409)

  // Зогсооход ижил дугаарууд санамсаргүй дараалалд орно
  const orders = new Set()
  for (let i = 0; i < 3; i++) {
    await admin('PUT', '/admin/draws/shuffle', { active: true })
    await admin('PUT', '/admin/draws/shuffle', { active: false })
    const { pool, shuffling } = await draw()
    assert.equal(shuffling, false)
    assert.deepEqual([...pool].sort((a, b) => a - b), before.pool)
    orders.add(pool.join())
  }
  assert.ok(orders.size > 1 || ![...orders].includes(before.pool.join()))

  // Хүрд хольсон дарааллаараа эргэнэ
  const { pool } = await draw()
  const spin = await admin('POST', '/admin/draws')
  assert.equal(spin.status, 201)
  const after = await draw()
  assert.deepEqual(after.current.segments, pool)
  assert.equal(after.shuffled, false)
  // Эргэж байх үед холихгүй
  assert.equal((await admin('PUT', '/admin/draws/shuffle', { active: true })).status, 409)
  t.mock.timers.tick(after.spinMs)
  await admin('PUT', '/admin/draws/shuffle', { active: true })
  assert.equal((await draw()).shuffled, true)
  await admin('PUT', '/admin/draws/shuffle', { active: false })
  assert.deepEqual((await draw()).pool.length, pool.length - 1)

  // Холиж байхад бүх сугалааг устгавал хүрд гацахгүй, шинэ сугалаа эрэмбэтэй эхэлнэ
  await admin('PUT', '/admin/draws/shuffle', { active: true })
  await admin('DELETE', '/admin/lottery/tickets')
  assert.equal((await draw()).shuffling, false)
  for (const m of (await device()('GET', '/lottery')).body.members) await device()('POST', '/lottery', { memberId: m.id })
  const fresh = (await draw()).pool
  assert.deepEqual(fresh, [...fresh].sort((a, b) => a - b))
  assert.equal((await admin('POST', '/admin/draws')).status, 201)
})

test('баг: нэрээ сонгож орно, өөрийн багийн хүнд санал өгөхгүй', async () => {
  const admin = await adminDevice()
  await admin('DELETE', '/admin/lottery/tickets')
  const people = ['Ану', 'Болд', 'Цэцэг', 'Тэмүүлэн', 'Э. Сараа']
  await admin('PUT', '/admin/lottery', { tables: 2, agentText: 'Нууц', greeting: 'Мэнд', members: people.map((name) => ({ name, table: null })) })
  assert.equal((await admin('PUT', '/admin/teams', { teams: [{ name: 'ET1', members: ['Хэн нэгэн'] }] })).status, 400)
  assert.equal((await admin('PUT', '/admin/teams', { teams: [{ name: 'ET1', members: ['Ану'] }, { name: 'ET2', members: ['Ану'] }] })).status, 400)
  // Зайтай, зайгүй бичсэн нэрийг нэг хүн гэж танина
  const teams = [{ name: 'ET1', members: ['Ану', 'Болд'] }, { name: 'ET2', members: ['Цэцэг', 'Э.Сараа'] }]
  assert.equal((await admin('PUT', '/admin/teams', { teams })).status, 200)
  const state = (await admin('GET', '/admin/state')).body
  assert.deepEqual(state.lottery.members.map((m) => m.team), ['ET1', 'ET1', 'ET2', null, 'ET2'])

  const { body: { id } } = await admin('POST', '/admin/questions', {
    text: 'Шилдэг багийн гишүүн?',
    options: [{ text: 'Болд', team: 'ET1' }, { text: 'Цэцэг', team: 'ET2' }],
  })
  await admin('POST', '/admin/questions', { text: 'Зөвхөн ET1?', options: [{ text: 'Ану', team: 'ET1' }, { text: 'Болд', team: 'ET1' }] })

  const anu = device()
  const listed = (await anu('GET', '/me')).body.members
  assert.equal((await anu('POST', '/join', { name: 'Ану' })).status, 400) // жагсаалт байвал нэрээ сонгоно
  const joined = (await anu('POST', '/join', { memberId: listed[0].id })).body
  assert.equal(joined.name, 'Ану')
  const question = joined.pending.find((q) => q.id === id)
  assert.deepEqual(question.options.map((o) => [o.text, o.isOwnTeam]), [['Болд', true], ['Цэцэг', false]])
  // Бүх хариулт нь өөрийн багийнх бол асуулт гарахгүй
  assert.ok(!joined.pending.some((q) => q.text === 'Зөвхөн ET1?'))
  assert.equal((await anu('POST', '/vote', { questionId: id, optionId: question.options[0].id })).status, 400)
  assert.equal((await anu('POST', '/vote', { questionId: id, optionId: question.options[1].id })).status, 200)
  assert.equal((await device()('POST', '/join', { memberId: listed[0].id })).status, 409)

  // Баггүй хүн хэнд ч өгнө
  const free1 = device()
  const free = (await free1('POST', '/join', { memberId: listed[3].id })).body.pending.find((q) => q.id === id)
  assert.ok(free.options.every((o) => !o.isOwnTeam))
  assert.equal((await free1('POST', '/vote', { questionId: id, optionId: free.options[0].id })).status, 200)
})

test('сугалаа авсан утсаар санал өгөхөд нэрээ дахин сонгохгүй', async () => {
  const admin = await adminDevice()
  const people = ['Ану', 'Болд', 'Цэцэг', 'Тэмүүлэн', 'Э. Сараа', 'Хонгор', 'Мөнх', 'Дулмаа']
  await admin('PUT', '/admin/lottery', { tables: 2, agentText: 'Нууц', greeting: 'Мэнд', members: people.map((name) => ({ name, table: null })) })
  const members = (await device()('GET', '/lottery')).body.members
  const id = (name) => members.find((m) => m.name === name).id

  const phone = device()
  await phone('POST', '/lottery', { memberId: id('Хонгор'), table: 1 })
  const me = (await phone('GET', '/me')).body
  assert.equal(me.name, 'Хонгор')
  assert.ok(me.pending.length > 0)
  assert.equal((await phone('GET', '/me')).body.name, 'Хонгор') // дахин ороход ижил хүн
  assert.equal((await device()('POST', '/join', { memberId: id('Хонгор') })).status, 409)

  // Тэр нэрээр өөр утаснаас санал өгөхөөр бүртгүүлсэн бол нэрээ сонгуулна
  await device()('POST', '/join', { memberId: id('Мөнх') })
  const late = device()
  await late('POST', '/lottery', { memberId: id('Мөнх'), table: 2 })
  assert.equal((await late('GET', '/me')).body.name, null)
  assert.equal((await late('POST', '/join', { memberId: id('Болд') })).status, 409) // сугалаа авснаас өөр нэрээр орохгүй

  // Эхлээд санал өгөхөөр бүртгүүлсэн утас зөвхөн өөрийнхөө дугаарыг авна
  const voter = device()
  assert.equal((await voter('POST', '/join', { memberId: id('Дулмаа') })).status, 200)
  const lottery = (await voter('GET', '/lottery')).body
  assert.deepEqual([lottery.owner, lottery.members.map((m) => m.name)], ['Дулмаа', ['Дулмаа']])
  assert.equal((await voter('POST', '/lottery', { memberId: id('Болд'), table: 1 })).status, 409)
  assert.equal((await voter('POST', '/lottery', { memberId: id('Дулмаа'), table: 1 })).body.ticket.name, 'Дулмаа')
})

test('өмнө нь хоёр нэрээр бүртгүүлсэн утас сугалааны нэр рүүгээ шилжинэ, өгсөн санал алдагдахгүй', async () => {
  const dbPath = tempDb()
  const { app } = await createApp({ adminPassword: 'nuuts-ug', imagesDir, dbPath })
  const own = app.listen(0)
  await new Promise((resolve) => own.once('listening', resolve))
  const db = new DatabaseSync(dbPath)
  for (const [id, name] of [[1, 'Чинбат'], [2, 'Мөнхдэлгэр'], [3, 'Туяа'], [4, 'Сараа']]) {
    db.prepare('INSERT INTO members (id, name, name_key) VALUES (?, ?, ?)').run(id, name, name.toLowerCase())
  }
  const mixUp = (voterId, voterName, ticketId) => {
    db.prepare('INSERT INTO voters (name, name_key, token, member_id) VALUES (?, ?, ?, ?)').run(voterName, voterName.toLowerCase(), `v${voterId}`, voterId)
    db.prepare('INSERT INTO tickets (member_id, number, table_no, token) VALUES (?, ?, 1, ?)').run(ticketId, ticketId, `t${ticketId}`)
    return async () => (await (await fetch(`http://localhost:${own.address().port}/api/me`, { headers: { cookie: `voter=v${voterId}; ticket=t${ticketId}` } })).json()).name
  }
  const names = () => db.prepare('SELECT name FROM voters ORDER BY name').all().map((v) => v.name)
  try {
    const phone = mixUp(2, 'Мөнхдэлгэр', 1)
    assert.equal(await phone(), 'Чинбат')
    assert.deepEqual(names(), ['Чинбат'])

    const voted = mixUp(3, 'Туяа', 4)
    db.exec("INSERT INTO questions (id, text) VALUES (1, 'Асуулт?'); INSERT INTO answers (voter_id, question_id, text) SELECT id, 1, 'А' FROM voters WHERE name = 'Туяа'")
    assert.equal(await voted(), 'Туяа')
    assert.deepEqual(names(), ['Туяа', 'Чинбат'])
  } finally {
    db.close()
    own.close()
  }
})

test('гишүүд, баг, сугалааны тохиргоо JSON файлд хадгалагдаж, эхлэхэд автоматаар орно', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'new-year-vote-'))
  const rosterPath = join(dir, 'members.json')
  const run = async (dbPath, fn) => {
    const { app } = await createApp({ adminPassword: 'nuuts-ug', imagesDir: dir, rosterPath, dbPath })
    const own = app.listen(0)
    await new Promise((resolve) => own.once('listening', resolve))
    const main = base
    base = `http://localhost:${own.address().port}/api`
    try {
      await fn(await adminDevice())
    } finally {
      base = main
      own.closeAllConnections()
      own.close()
    }
  }
  const lottery = async (admin) => (await admin('GET', '/admin/state')).body.lottery
  const read = () => JSON.parse(readFileSync(rosterPath, 'utf8'))
  const expected = {
    tables: 3, agentText: 'Нууц', greeting: 'Мэнд',
    members: [{ name: 'Ану', table: 2, team: 'ET1' }, { name: 'Болд', table: null, team: null }],
  }
  try {
    await run(tempDb(), async (admin) => {
      const members = expected.members.map(({ name, table }) => ({ name, table }))
      assert.equal((await admin('PUT', '/admin/lottery', { ...expected, members })).status, 200)
      assert.equal((await admin('PUT', '/admin/teams', { teams: [{ name: 'ET1', members: ['Ану'] }] })).status, 200)
      assert.deepEqual(read(), expected)
    })
    // Хоосон өгөгдлийн сантай шинэ сервер файлаас бүгдийг оруулна
    const dbPath = join(dir, 'vote.db')
    await run(dbPath, async (admin) => {
      const state = await lottery(admin)
      assert.deepEqual([state.tables, state.agentText, state.greeting], [3, 'Нууц', 'Мэнд'])
      assert.deepEqual(state.members.map((m) => [m.name, m.assignedTable, m.team]), [['Ану', 2, 'ET1'], ['Болд', null, null]])
    })
    // Гараар зассан файл дахин эхлэхэд орно
    writeFileSync(rosterPath, JSON.stringify({ ...expected, members: [{ name: 'Болд', table: 1, team: 'ET2' }] }))
    await run(dbPath, async (admin) => {
      assert.deepEqual((await lottery(admin)).members.map((m) => [m.name, m.assignedTable, m.team]), [['Болд', 1, 'ET2']])
    })
    // Алдаатай файл өмнөх өгөгдлийг эвдэхгүй
    for (const bad of ['{ эвдэрсэн', JSON.stringify({ ...expected, members: [{ name: 'Ану', team: 'А'.repeat(41) }] })]) {
      writeFileSync(rosterPath, bad)
      await run(dbPath, async (admin) => assert.deepEqual((await lottery(admin)).members.map((m) => m.name), ['Болд']))
      assert.equal(readFileSync(rosterPath, 'utf8'), bad)
    }
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('дубын бичлэг оруулж, тоглуулж, устгана', async () => {
  const admin = await adminDevice()
  const dub = async () => (await admin('GET', '/admin/state')).body.dub
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(26 * 1024 * 1024)])
  const filesBefore = readdirSync(imagesDir).length

  assert.equal((await device()('PATCH', '/admin/dub', { playing: true })).status, 401)
  assert.equal((await admin('PATCH', '/admin/dub', { restart: true })).status, 409)
  assert.equal((await admin('POST', '/admin/videos', png)).status, 400)
  assert.equal(readdirSync(imagesDir).length, filesBefore)

  const first = (await admin('POST', `/admin/videos?name=${encodeURIComponent('Кино 1')}`, mp4)).body.id
  const second = (await admin('POST', '/admin/videos?name=2', mp4)).body.id
  const initial = await dub()
  assert.deepEqual([initial.videoId, initial.videos[0].name, initial.playing, initial.muted], [first, 'Кино 1', false, true])

  await admin('PATCH', '/admin/screen', { mode: 'dub' })
  await admin('PATCH', '/admin/dub', { restart: true, muted: false })
  const playing = await dub()
  assert.deepEqual([playing.playing, playing.muted, playing.run], [true, false, initial.run + 1])

  assert.equal(playing.view, 'video')

  // Карт сонгоход бичлэг нь шууд эхнээсээ тоглоно, өөр горим руу шилжихэд зогсоно
  await admin('PATCH', '/admin/dub', { videoId: second })
  const picked = await dub()
  assert.deepEqual([picked.videoId, picked.view, picked.playing, picked.run], [second, 'video', true, playing.run + 1])
  await admin('PATCH', '/admin/screen', { mode: 'images' })
  assert.equal((await dub()).playing, false)

  // Карт нэг нэгээрээ илчлэгдэхэд юу ч тоглохгүй, дахин нуух хүртэл илэрхий үлдэнэ
  const stage = async () => {
    const { view, revealed, started, played, playing } = await dub()
    return [view, revealed, started, played, playing]
  }
  await admin('PATCH', '/admin/screen', { mode: 'dub' })
  await admin('PATCH', '/admin/dub', { reset: true })
  assert.deepEqual(await stage(), ['menu', [], false, [], false])
  await admin('PATCH', '/admin/dub', { reveal: second })
  assert.deepEqual(await stage(), ['menu', [second], false, [], false])
  await admin('PATCH', '/admin/dub', { reveal: first })
  await admin('PATCH', '/admin/dub', { start: true })
  assert.deepEqual(await stage(), ['menu', [second, first], true, [], false])
  assert.equal((await admin('PATCH', '/admin/dub', { reveal: 9999 })).status, 404)
  await admin('PATCH', '/admin/dub', { videoId: second })
  await admin('PATCH', '/admin/dub', { menu: true })
  assert.deepEqual(await stage(), ['menu', [second, first], true, [second], false])
  await admin('PATCH', '/admin/dub', { playing: true })
  await admin('DELETE', `/admin/videos/${second}`)
  assert.equal((await dub()).view, 'menu')

  assert.equal((await admin('PATCH', '/admin/dub', { videoId: 9999 })).status, 404)
  assert.equal((await admin('DELETE', `/admin/videos/${first}`)).status, 200)
  assert.equal((await dub()).videoId, null)
  assert.equal(readdirSync(imagesDir).length, filesBefore)
})

test('videos хавтсан дахь бичлэг эхлэхэд нэг л удаа орно', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'new-year-vote-'))
  const videosDir = mkdtempSync(join(tmpdir(), 'new-year-vote-'))
  writeFileSync(join(videosDir, 'Кино.mp4'), 'mp4')
  writeFileSync(join(videosDir, 'notes.txt'), 'бичлэг биш')
  const dbPath = join(dir, 'vote.db')
  for (let start = 0; start < 2; start++) await createApp({ dbPath, imagesDir: dir, videosDir })
  const rows = new DatabaseSync(dbPath).prepare('SELECT name, file FROM videos').all()
  assert.deepEqual(rows.map((v) => v.name), ['Кино'])
  assert.equal(readFileSync(join(dir, rows[0].file), 'utf8'), 'mp4')
  rmSync(dir, { recursive: true })
  rmSync(videosDir, { recursive: true })
})

test('зэрэг дугаар авахад давхцахгүй, нэг нэрээр нэг л хүн авна', async () => {
  const admin = await adminDevice()
  await admin('DELETE', '/admin/lottery/tickets')
  const people = Array.from({ length: 20 }, (_, i) => ({ name: `Зэрэг ${i + 1}`, table: (i % 4) + 1 }))
  const settings = { tables: 4, agentText: 'Нууц', greeting: 'Мэнд', members: people }
  assert.equal((await admin('PUT', '/admin/lottery', settings)).status, 200)
  const { members } = (await device()('GET', '/lottery')).body

  const tickets = await Promise.all(members.map((m) => device()('POST', '/lottery', { memberId: m.id })))
  assert.ok(tickets.every((t) => t.status === 200))
  assert.equal(new Set(tickets.map((t) => t.body.ticket.number)).size, 20)
  for (const table of [1, 2, 3, 4]) {
    assert.equal(tickets.filter((t) => t.body.ticket.table === table).length, 5)
  }

  await admin('DELETE', '/admin/lottery/tickets')
  const sameName = await Promise.all(Array.from({ length: 5 }, () => device()('POST', '/lottery', { memberId: members[0].id })))
  assert.deepEqual(sameName.map((t) => t.status).sort(), [200, 409, 409, 409, 409])
})

test('зэрэг дарсан ч санал нэг л удаа тоологдоно', async () => {
  const admin = await adminDevice()
  const { id } = (await admin('POST', '/admin/questions', { text: 'Зэрэг санал?', options: opts('А', 'Б') })).body
  const { members } = (await device()('GET', '/me')).body
  const total = async () => (await admin('GET', '/admin/state')).body.questions.find((q) => q.id === id).total

  const phone = device()
  const { pending } = (await phone('POST', '/join', { memberId: members[0].id })).body
  const [a, b] = pending.find((q) => q.id === id).options
  const taps = await Promise.all([a, b, a, b].map((o) => phone('POST', '/vote', { questionId: id, optionId: o.id })))
  assert.deepEqual(taps.map((t) => t.status).sort(), [200, 409, 409, 409])
  assert.equal(await total(), 1)

  const phones = members.slice(1, 9).map((m) => ({ m, phone: device() }))
  await Promise.all(phones.map(({ m, phone }) => phone('POST', '/join', { memberId: m.id })))
  const votes = await Promise.all(phones.map(({ phone }) => phone('POST', '/vote', { questionId: id, optionId: a.id })))
  assert.ok(votes.every((v) => v.status === 200))
  assert.equal(await total(), 9)

  // Нэг нэрээр хоёр утас зэрэг бүртгүүлэхэд нэг нь л орно
  const joins = await Promise.all([device(), device()].map((d) => d('POST', '/join', { memberId: members[10].id })))
  assert.deepEqual(joins.map((j) => j.status).sort(), [200, 409])
})

test('хоёр админ зэрэг дарахад хүрд нэг л удаа эргэнэ', async () => {
  const admin = await adminDevice()
  const spins = await Promise.all(Array.from({ length: 4 }, () => admin('POST', '/admin/draws')))
  assert.deepEqual(spins.map((s) => s.status).sort(), [201, 409, 409, 409])
})

test('багийн оноо: үеүдийн оноо нэмэгдэж, ширээ бүр нэг баг болно', async () => {
  const admin = await adminDevice()
  const scores = async () => (await admin('GET', '/admin/state')).body.scores
  const save = (names, rounds, agents = [0, 0]) => admin('PUT', '/admin/scores', { names, rounds, agents })
  const setTables = (tables) => admin('PUT', '/admin/lottery', { tables, agentText: 'Нууц', greeting: 'Мэнд', members: [] })
  await admin('DELETE', '/admin/lottery/tickets')
  await setTables(2)
  assert.deepEqual(await scores(), {
    step: 0,
    rounds: ['Game 1', 'Game 2', 'Game 3'],
    editableRounds: 3,
    teams: [1, 2].map((table) => ({ table, name: '', agentPoints: 0, scores: [0, 0, 0], total: 0 })),
  })

  assert.equal((await device()('PUT', '/admin/scores', {})).status, 401)
  assert.equal((await save(['А', ''], [{ name: 'Quiz', scores: [10, 20] }, { name: 'Дуб', scores: [15, -5] }])).status, 200)
  const saved = {
    step: 0,
    rounds: ['Quiz', 'Дуб'],
    editableRounds: 2,
    teams: [{ table: 1, name: 'А', agentPoints: 0, scores: [10, 15], total: 25 }, { table: 2, name: '', agentPoints: 0, scores: [20, -5], total: 15 }],
  }
  assert.deepEqual(await scores(), saved)

  const round = { name: 'Quiz', scores: [1, 2] }
  assert.equal((await save(['', ''], [])).status, 400)
  assert.equal((await save(['', ''], [{ ...round, name: ' ' }])).status, 400)
  assert.equal((await save(['', ''], [{ ...round, scores: [1, 1.5] }])).status, 400)
  assert.equal((await save(['', ''], [{ ...round, scores: [1] }])).status, 409)
  assert.equal((await save([''], [round])).status, 409)
  assert.deepEqual(await scores(), saved)

  // Агентын оноо сүүлийн үе болж, нийт дээр нэмэгдэнэ
  const rounds = [{ name: 'Quiz', scores: [10, 20] }, { name: 'Дуб', scores: [15, -5] }]
  assert.equal((await save(['А', ''], rounds, [1])).status, 409)
  assert.equal((await save(['А', ''], rounds, [0, 30])).status, 200)
  const withAgents = await scores()
  assert.deepEqual([withAgents.rounds, withAgents.editableRounds], [['Quiz', 'Дуб', 'Нууц агент'], 2])
  assert.deepEqual(withAgents.teams.map((team) => [team.scores, team.agentPoints, team.total]), [[[10, 15, 0], 0, 25], [[20, -5, 30], 30, 45]])
  await save(['А', ''], rounds)
  assert.deepEqual(await scores(), saved)

  // Ширээ нэмэгдэхэд өмнөх оноо хэвээр, шинэ баг 0 оноотой
  await setTables(3)
  assert.deepEqual((await scores()).teams, [...saved.teams, { table: 3, name: '', agentPoints: 0, scores: [0, 0], total: 0 }])
  assert.equal((await admin('PATCH', '/admin/screen', { mode: 'scores' })).status, 200)
  for (const [scoreStep, status] of [[2, 200], [3, 400], [-1, 400]]) {
    assert.equal((await admin('PATCH', '/admin/screen', { scoreStep })).status, status)
  }
  assert.equal((await scores()).step, 2)
  await admin('PATCH', '/admin/screen', { mode: 'images' })
  await admin('PATCH', '/admin/screen', { mode: 'scores' })
  assert.equal((await scores()).step, 0)
  await admin('PATCH', '/admin/screen', { mode: 'images' })
})

test('сонгосон зургийг тайзан дээр тогтооно, устгавал эсвэл дахин ороход ээлжлэн гарна', async () => {
  const admin = await adminDevice()
  const pinned = async () => (await admin('GET', '/admin/state')).body.screen.imageId
  const pin = async (imageId) => (await admin('PATCH', '/admin/screen', { imageId })).status
  await admin('PATCH', '/admin/screen', { mode: 'images' })
  const [first, second] = [(await admin('POST', '/admin/images', png)).body.id, (await admin('POST', '/admin/images', png)).body.id]
  assert.equal(await pinned(), null)
  assert.equal(await pin(second), 200)
  assert.equal(await pinned(), second)
  assert.equal(await pin(99_999), 404)
  assert.equal(await pin(null), 200)
  assert.equal(await pinned(), null)

  await pin(first)
  await admin('PATCH', '/admin/screen', { mode: 'game3' })
  await admin('PATCH', '/admin/screen', { mode: 'images' })
  assert.equal(await pinned(), null)
  await pin(first)
  await admin('DELETE', `/admin/images/${first}`)
  assert.equal(await pinned(), null)
  await admin('DELETE', `/admin/images/${second}`)
})

test('нууц агентын зураг ээлжлэн гарахгүй, зөвхөн сонгоход гарна', async () => {
  const admin = await adminDevice()
  const state = async () => (await admin('GET', '/admin/state')).body
  await admin('PUT', '/admin/lottery', { tables: 2, agentText: 'Нууц', greeting: 'Мэнд', members: [{ name: 'Агент Х', table: 1 }, { name: 'Зочин У', table: 2 }] })
  const [agent, guest] = (await state()).lottery.members
  await admin('PUT', '/admin/agents', { agents: [{ id: agent.id, image: null }] })
  const [agentPhone, guestPhone] = [device(), device()]
  await agentPhone('POST', '/lottery', { memberId: agent.id })
  await guestPhone('POST', '/lottery', { memberId: guest.id })

  for (const phone of [guestPhone, device()]) {
    assert.equal((await phone('GET', '/agent/photos')).status, 403)
    assert.equal((await phone('POST', '/agent/photos', png)).status, 403)
  }
  assert.equal((await agentPhone('POST', '/agent/photos', Buffer.from('<svg/>'))).status, 400)
  assert.equal((await agentPhone('POST', '/agent/photos', png)).status, 201)
  assert.equal((await agentPhone('GET', '/agent/photos')).body.count, 1)

  const [photo] = (await state()).images
  assert.deepEqual([photo.inSlides, photo.isFromAgent, photo.agent], [false, true, 'Агент Х'])
  await admin('PATCH', '/admin/screen', { mode: 'images' })
  await admin('PATCH', '/admin/screen', { imageId: photo.id })
  assert.equal((await state()).screen.imageId, photo.id)
  assert.equal((await agentPhone('PATCH', `/admin/images/${photo.id}`, { inSlides: true })).status, 401)
  await admin('PATCH', `/admin/images/${photo.id}`, { inSlides: true })
  assert.equal((await state()).images[0].inSlides, true)
  assert.equal((await admin('PATCH', '/admin/images/99999', { inSlides: true })).status, 404)
  await admin('DELETE', `/admin/images/${photo.id}`)
  await admin('PUT', '/admin/agents', { agents: [] })
})

test('ялагчийн камерын дохио зөвхөн нэвтэрсэн утас, дэлгэц хооронд дамжина', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'new-year-vote-cam-'))
  const dbPath = join(dir, 'vote.db')
  const { app, camera, close } = await createApp({ adminPassword: 'nuuts-ug', imagesDir: dir, dbPath, httpsPort: 3443 })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  camera.attach(server)
  const port = server.address().port
  const origin = `http://127.0.0.1:${port}`

  const login = await fetch(`${origin}/api/admin/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'nuuts-ug' }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.getSetCookie().map((part) => part.split(';')[0]).join('; ')

  const state = await fetch(`${origin}/api/admin/state`, { headers: { cookie } }).then((res) => res.json())
  assert.equal(state.camera.connected, false)
  assert.equal(state.camera.showing, false)
  assert.match(state.camera.url, /^https:\/\/.+:3443\/camera$/)
  assert.ok(state.camera.qr)

  await new Promise((resolve, reject) => {
    const guest = new WebSocket(`ws://127.0.0.1:${port}/camera-signal?role=screen`)
    guest.on('unexpected-response', (_req, res) => {
      assert.equal(res.statusCode, 401)
      resolve()
    })
    guest.on('open', () => reject(new Error('нэвтрээгүй холболт нээгдэв')))
    guest.on('error', () => {})
  })

  const open = (role) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/camera-signal?role=${role}`, { headers: { cookie } })
    const inbox = []
    const waiters = []
    ws.on('message', (raw) => {
      const message = JSON.parse(String(raw))
      const waiter = waiters.shift()
      if (waiter) waiter(message)
      else inbox.push(message)
    })
    ws.next = () => inbox.length ? Promise.resolve(inbox.shift()) : new Promise((resolve) => waiters.push(resolve))
    ws.on('open', () => resolve(ws))
    ws.on('error', reject)
  })

  const screen = await open('screen')
  assert.deepEqual(await screen.next(), { type: 'hello', id: 1, publisher: false, showing: false })

  const phone = await open('camera')
  assert.deepEqual(await phone.next(), { type: 'hello', viewers: [1] })
  assert.deepEqual(await screen.next(), { type: 'publisher-joined' })
  assert.deepEqual(await screen.next(), { type: 'showing', live: true })

  const connected = await fetch(`${origin}/api/admin/state`, { headers: { cookie } }).then((res) => res.json())
  assert.equal(connected.camera.connected, true)
  assert.equal(connected.camera.showing, true)

  phone.send(JSON.stringify({ type: 'showing', live: false }))
  assert.deepEqual(await screen.next(), { type: 'showing', live: false })
  const hidden = await fetch(`${origin}/api/admin/state`, { headers: { cookie } }).then((res) => res.json())
  assert.equal(hidden.camera.connected, true)
  assert.equal(hidden.camera.showing, false)

  phone.send(JSON.stringify({ type: 'showing', live: true }))
  assert.deepEqual(await screen.next(), { type: 'showing', live: true })

  phone.send(JSON.stringify({ type: 'offer', to: 1, sdp: { type: 'offer', sdp: 'v=0' } }))
  assert.deepEqual(await screen.next(), { type: 'offer', to: 1, sdp: { type: 'offer', sdp: 'v=0' } })
  screen.send(JSON.stringify({ type: 'answer', sdp: { type: 'answer', sdp: 'v=0' } }))
  assert.deepEqual(await phone.next(), { type: 'answer', sdp: { type: 'answer', sdp: 'v=0' }, from: 1 })

  screen.send(JSON.stringify({ type: 'need-offer' }))
  assert.deepEqual(await phone.next(), { type: 'viewer-joined', id: 1 })

  phone.close()
  assert.deepEqual(await screen.next(), { type: 'publisher-left' })
  screen.close()
  server.close()
  close()
  rmSync(dir, { recursive: true })
})
