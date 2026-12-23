import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import express from 'express'
import { createApp } from './server/app.js'
import { access, port, seedFiles, stores } from './server/config.js'
import { lanAddress } from './server/util.js'

const root = fileURLToPath(new URL('.', import.meta.url))
mkdirSync(join(root, 'data'), { recursive: true })

// .env дотор Turso, Blob бичигдсэн байсан ч локал сервер үргэлж data хавтастай ажиллана
const { dbPath, imagesDir } = stores
const { app, password } = await createApp({ dbPath, imagesDir, ...seedFiles, ...access, port })

// Тайзны арын бичлэгүүд (Artist, Party): том тул build-д хуулахгүй, эндээс шууд тоглуулна
app.use('/backdrops', express.static(join(root, 'backdrops')))

if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({ root, server: { middlewareMode: true } })
  app.use(vite.middlewares)
} else {
  const dist = join(root, 'dist')
  app.use(express.static(dist))
  app.get('/{*page}', (req, res) => res.sendFile(join(dist, 'index.html')))
}

app.listen(port, () => {
  console.log(`
  Санал өгөх:   ${access.publicUrl || `http://${lanAddress()}:${port}`}
  Удирдлага:    http://localhost:${port}/admin
  Том дэлгэц:   http://localhost:${port}/screen
  Сугалаа:      http://localhost:${port}/lottery-screen
  Нууц үг:      ${password}
`)
})
