import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createApp, lanAddress } from './server.js'

const port = Number(process.env.PORT) || 3000
const dataDir = new URL('./data/', import.meta.url)
mkdirSync(dataDir, { recursive: true })

const { app, password } = createApp({
  dbPath: new URL('vote.db', dataDir).pathname,
  imagesDir: new URL('images', dataDir).pathname,
  videosDir: fileURLToPath(new URL('videos', import.meta.url)),
  rosterPath: new URL('members.json', import.meta.url).pathname,
  adminPassword: process.env.ADMIN_PASSWORD,
  publicUrl: process.env.PUBLIC_URL,
  port,
})

app.listen(port, () => {
  console.log(`
  Санал өгөх:   ${process.env.PUBLIC_URL || `http://${lanAddress()}:${port}`}
  Удирдлага:    http://localhost:${port}/admin
  Том дэлгэц:   http://localhost:${port}/screen
  Сугалаа:      http://localhost:${port}/lottery-screen
  Нууц үг:      ${password}
`)
})
