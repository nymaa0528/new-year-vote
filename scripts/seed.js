import { mkdirSync } from 'node:fs'
import { openStores } from '../server/app.js'
import { seedFiles, stores } from '../server/config.js'
import { importRoster } from '../server/lottery.js'
import { importVideos } from '../server/media.js'

// Нэг нь л тохируулагдсан бол өгөгдөл хоёр газар хуваагдана
if (Boolean(stores.dbUrl) !== Boolean(stores.blobToken)) {
  console.error('TURSO_DATABASE_URL, BLOB_READ_WRITE_TOKEN хоёрыг хамт тохируулна уу.')
  process.exit(1)
}
if (!stores.dbUrl) mkdirSync(new URL('../data/', import.meta.url), { recursive: true })
console.log(`Өгөгдлийн сан: ${stores.dbUrl ?? stores.dbPath}`)
const { db, storage } = await openStores(stores)
await importRoster(db, seedFiles.rosterPath)
await importVideos(db, storage, seedFiles.videosDir)
const [[members], [videos]] = await db.read(['SELECT COUNT(*) AS n FROM members'], ['SELECT COUNT(*) AS n FROM videos'])
console.log(`Гишүүд: ${members.n}, бичлэг: ${videos.n}`)
db.close()
