import { pathToFileURL } from 'node:url'

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    is_open INTEGER NOT NULL DEFAULT 1,
    title TEXT,
    is_podium INTEGER NOT NULL DEFAULT 0
  )`,
  // Сонголтгүй асуулт = чөлөөт хариулттай асуулт
  `CREATE TABLE IF NOT EXISTS options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    image TEXT,
    team TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS voters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    token TEXT NOT NULL UNIQUE,
    member_id INTEGER
  )`,
  // PRIMARY KEY нь нэг хүн нэг асуултад нэг л удаа санал өгөхийг баталгаажуулна
  `CREATE TABLE IF NOT EXISTS answers (
    voter_id INTEGER NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    option_id INTEGER REFERENCES options(id),
    text TEXT,
    PRIMARY KEY (voter_id, question_id)
  )`,
  // member_id: зураг илгээсэн нууц агент. in_slides = 0 бол ээлжлэн гарахгүй, зөвхөн сонгоход гарна.
  `CREATE TABLE IF NOT EXISTS images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file TEXT NOT NULL,
    member_id INTEGER,
    in_slides INTEGER NOT NULL DEFAULT 1
  )`,
  'CREATE TABLE IF NOT EXISTS videos (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, file TEXT NOT NULL)',
  // table_no: хуваарилсан ширээ, хоосон бол хүн өөрөө сонгоно. team: өөрийн багийн хүнд санал өгөхгүй.
  `CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    table_no INTEGER,
    team TEXT
  )`,
  // UNIQUE нь нэг хүн нэг л дугаар авч, дугаар давхцахгүйг баталгаажуулна
  `CREATE TABLE IF NOT EXISTS tickets (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    number INTEGER NOT NULL UNIQUE,
    table_no INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE
  )`,
  // Нууц агентаар сонгогдсон хүмүүс. points-ийг ашиглахаа больсон: ширээний нийт оноо гарна.
  `CREATE TABLE IF NOT EXISTS agents (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    points INTEGER NOT NULL DEFAULT 0,
    image TEXT
  )`,
  // segments нь азтан тодрох үед хүрдэн дээр байсан дугаарууд
  `CREATE TABLE IF NOT EXISTS draws (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number INTEGER NOT NULL,
    name TEXT NOT NULL,
    table_no INTEGER NOT NULL,
    segments TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
]
const TABLE_COUNT = SCHEMA.length

// Өмнөх хувилбарын өгөгдлийн санд дутуу байж болох баганууд
const ADDED_COLUMNS = [
  ['questions', 'title', 'TEXT'],
  ['questions', 'is_podium', 'INTEGER NOT NULL DEFAULT 0'],
  ['options', 'image', 'TEXT'],
  ['options', 'team', 'TEXT'],
  ['members', 'table_no', 'INTEGER'],
  ['members', 'team', 'TEXT'],
  ['voters', 'member_id', 'INTEGER'],
  ['images', 'member_id', 'INTEGER'],
  ['images', 'in_slides', 'INTEGER NOT NULL DEFAULT 1'],
]

const BUSY_RETRIES = 6
const isBusy = (error) => /SQLITE_BUSY/.test(`${error.code} ${error.message}`)

async function withRetry(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (error) {
      if (!isBusy(error) || attempt >= BUSY_RETRIES) throw error
      await new Promise((resolve) => setTimeout(resolve, 40 * 2 ** attempt * (0.5 + Math.random())))
    }
  }
}

/** Client, transaction хоёрыг ижил аргаар дуудна */
const queries = (target) => ({
  all: async (sql, ...args) => (await target.execute({ sql, args })).rows,
  get: async (sql, ...args) => (await target.execute({ sql, args })).rows[0],
  run: async (sql, ...args) => {
    const { rowsAffected, lastInsertRowid } = await target.execute({ sql, args })
    return { changes: rowsAffected, id: Number(lastInsertRowid) }
  },
})
const toStatements = (list) => list.map(([sql, ...args]) => ({ sql, args }))

export async function openDatabase({ dbPath, dbUrl, dbToken }) {
  // Локал файлын native сан Vercel-ийн функцэд хэрэггүй тул тусад нь ачаална
  const { createClient } = dbUrl ? await import('@libsql/client/http') : await import('@libsql/client/sqlite3')
  const client = createClient(dbUrl ? { url: dbUrl.replace(/^libsql:/, 'https:'), authToken: dbToken } : { url: pathToFileURL(dbPath).href })

  // Локал SQLite зэрэг хоёр бичилтэд SQLITE_BUSY өгөх тул нэг процессын бичилтүүдийг дараалуулна
  let tail = Promise.resolve()
  const write = (fn) => {
    if (dbUrl) return withRetry(fn)
    const result = tail.then(() => withRetry(fn))
    tail = result.catch(() => {})
    return result
  }

  const direct = queries(client)
  const db = {
    all: direct.all,
    get: direct.get,
    run: (sql, ...args) => write(() => direct.run(sql, ...args)),
    /** Олон уншилтыг нэг удаагийн сүлжээний дуудлагаар авна */
    read: async (...list) => (await client.batch(toStatements(list), 'read')).map((r) => r.rows),
    writeAll: (...list) => write(() => client.batch(toStatements(list), 'write')),
    transaction: (fn) =>
      write(async () => {
        const tx = await client.transaction('write')
        try {
          const result = await fn({
            ...queries(tx),
            read: async (...list) => (await tx.batch(toStatements(list))).map((r) => r.rows),
            writeAll: (...list) => list.length ? tx.batch(toStatements(list)) : [],
          })
          await tx.commit()
          return result
        } finally {
          tx.close() // commit хийгээгүй бол буцаана
        }
      }),
    close: () => client.close(),
  }
  await migrate(db)
  return db
}

async function migrate(db) {
  const names = SCHEMA.map((sql) => sql.match(/EXISTS (\w+)/)[1])
  const existing = await db.get(
    `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (${names.map(() => '?').join()})`, ...names)
  if (existing.n < TABLE_COUNT) await db.writeAll(...SCHEMA.map((sql) => [sql]))
  const columns = await db.read(...ADDED_COLUMNS.map(([table]) => [`SELECT name FROM pragma_table_info('${table}')`]))
  for (const [i, [table, column, type]] of ADDED_COLUMNS.entries()) {
    if (!columns[i].some((c) => c.name === column)) await db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
  }
}

export const SAVE_SETTING = 'INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'
export const settingsFrom = (rows) => {
  const values = new Map(rows.map((r) => [r.key, r.value]))
  return (key, initial = '') => values.get(key) ?? initial
}
export const loadSettings = async (db) => settingsFrom(await db.all('SELECT * FROM settings'))
