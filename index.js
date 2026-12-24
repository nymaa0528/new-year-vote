import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import express from 'express'
import { createApp } from './server/app.js'
import { cameraCerts } from './server/certs.js'
import { access, httpsPort, port, seedFiles, stores } from './server/config.js'
import { lanAddress } from './server/util.js'

const root = fileURLToPath(new URL('.', import.meta.url))
mkdirSync(join(root, 'data'), { recursive: true })

const { dbPath, imagesDir } = stores
const { app, password, camera } = await createApp({ dbPath, imagesDir, ...seedFiles, ...access, port, httpsPort })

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

const server = createServer(app)
camera.attach(server)
server.listen(port, () => {
  console.log(`
  Санал өгөх:   ${access.publicUrl || `http://${lanAddress()}:${port}`}
  Удирдлага:    http://localhost:${port}/admin
  Том дэлгэц:   http://localhost:${port}/screen
  Сугалаа:      http://localhost:${port}/lottery-screen
  Ялагчийн камер: https://${lanAddress()}:${httpsPort}/camera
  Нууц үг:      ${password}
`)
})

const httpsServer = createHttpsServer(cameraCerts(join(root, 'data')), app)
camera.attach(httpsServer)
httpsServer.listen(httpsPort)
