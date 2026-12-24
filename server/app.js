import { randomBytes, timingSafeEqual } from 'node:crypto'
import express from 'express'
import { adminRoutes } from './admin.js'
import { createCameraHub } from './camera.js'
import { loadSettings, openDatabase } from './db.js'
import { importRoster } from './lottery.js'
import { importVideos, mediaRoutes } from './media.js'
import { blobStorage, diskStorage } from './storage.js'
import { HttpError, readCookie, setCookie, sha } from './util.js'
import { guestRoutes } from './voting.js'

export async function openStores({ dbPath, dbUrl, dbToken, imagesDir, blobToken }) {
  const storage = blobToken ? blobStorage(blobToken) : diskStorage(imagesDir)
  return { db: await openDatabase({ dbPath, dbUrl, dbToken }), storage }
}

export async function createApp({ videosDir, rosterPath, adminPassword, publicUrl, port = 3000, httpsPort, ...stores }) {
  const { db, storage } = await openStores(stores)
  if (rosterPath) {
    try {
      await importRoster(db, rosterPath)
    } catch (error) {
      // Файл алдаатай байсан ч үдэшлэг зогсохгүй: өмнөх өгөгдлөөр ажиллана
      console.error(`${rosterPath} файлыг оруулж чадсангүй, өмнөх өгөгдлөөр ажиллана: ${error.message}`)
    }
  }
  if (videosDir) await importVideos(db, storage, videosDir)

  const insert = 'INSERT OR IGNORE INTO settings VALUES (?, ?)'
  if (!(await loadSettings(db))('secret')) {
    await db.writeAll([insert, 'password', randomBytes(5).toString('hex')], [insert, 'secret', randomBytes(32).toString('hex')])
  }
  const setting = await loadSettings(db)
  const password = adminPassword || setting('password')
  const adminToken = sha(setting('secret') + password).toString('hex')
  const camera = createCameraHub(() => adminToken)

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', true) // ngrok, Vercel-ийн ард https хаягийг зөв гаргана

  const requireAdmin = (req, res, next) => {
    if (!timingSafeEqual(sha(readCookie(req, 'admin')), sha(adminToken))) throw new HttpError(401, 'Нэвтэрнэ үү.')
    next()
  }

  app.use('/images', requireAdmin, storage.serve)
  app.use('/api', express.json({ limit: '20kb' }))
  app.use('/api', guestRoutes(db, storage))
  app.post('/api/admin/login', (req, res) => {
    if (!timingSafeEqual(sha(req.body?.password), sha(password))) throw new HttpError(401, 'Нууц үг буруу байна.')
    setCookie(req, res, 'admin', adminToken)
    res.json({ ok: true })
  })
  app.use('/api/admin', requireAdmin, mediaRoutes(db, storage), adminRoutes(db, storage, { rosterPath, publicUrl, port, httpsPort, camera }))
  app.use(['/api', '/images'], () => {
    throw new HttpError(404, 'Олдсонгүй.')
  })

  const handleError = (error, req, res, next) => {
    const status = error.status ?? 500
    if (status >= 500) console.error(error)
    if (status === 413) return res.status(413).json({ error: 'Файл хэт том байна. 25 MB-аас бага байх ёстой.' })
    res.status(status).json({ error: error instanceof HttpError ? error.message : 'Алдаа гарлаа. Дахин оролдоно уу.' })
  }
  app.use('/api', handleError)
  app.use('/images', handleError)

  return { app, password, adminToken, camera, close: () => db.close() }
}
