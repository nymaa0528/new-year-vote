import { createApp } from '../server/app.js'
import { access, stores } from '../server/config.js'

const REQUIRED = ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'BLOB_READ_WRITE_TOKEN', 'ADMIN_PASSWORD']

let ready = null

export default async function handler(req, res) {
  const missing = REQUIRED.filter((name) => !process.env[name])
  if (missing.length) {
    console.error(`Vercel дээр дутуу тохиргоо: ${missing.join(', ')}`)
    res.statusCode = 500
    res.setHeader('content-type', 'application/json; charset=utf-8')
    return res.end(JSON.stringify({ error: 'Серверийн тохиргоо дутуу байна. Vercel-ийн логийг шалгана уу.' }))
  }
  ready ??= createApp({ ...stores, ...access })
  try {
    const { app } = await ready
    app(req, res)
  } catch (error) {
    ready = null // дараагийн хүсэлт дахин холбогдож үзнэ
    console.error(error)
    res.statusCode = 503
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: 'Өгөгдлийн сантай холбогдсонгүй. Дахин оролдоно уу.' }))
  }
}
