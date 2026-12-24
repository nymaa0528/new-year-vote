import { existsSync, readdirSync } from 'node:fs'
import { join, parse } from 'node:path'
import express from 'express'
import { SAVE_SETTING, loadSettings, settingsFrom } from './db.js'
import { HttpError, clean, keyOf } from './util.js'

/** Тайзны зураг, хариултын зураг, ая, дубын бичлэг */
export function mediaRoutes(db, storage) {
  const router = express.Router()

  router.post('/uploads', async (req, res) => {
    if (storage.kind !== 'blob') throw new HttpError(404, 'Олдсонгүй.')
    res.json(await storage.issueUploadToken(req))
  })

  router.post('/images', async (req, res) => {
    const { id } = await db.run('INSERT INTO images (file) VALUES (?)', await storage.receive(req, res, 'image'))
    res.status(201).json({ id })
  })

  router.patch('/images/:id', async (req, res) => {
    const { changes } = await db.run('UPDATE images SET in_slides = ? WHERE id = ?', req.body?.inSlides ? 1 : 0, Number(req.params.id) || 0)
    if (!changes) throw new HttpError(404, 'Зураг олдсонгүй.')
    res.json({ ok: true })
  })

  router.delete('/images/:id', async (req, res) => {
    const image = await db.get('SELECT * FROM images WHERE id = ?', Number(req.params.id) || 0)
    if (!image) throw new HttpError(404, 'Зураг олдсонгүй.')
    await db.run('DELETE FROM images WHERE id = ?', image.id)
    await storage.remove([image.file])
    res.json({ ok: true })
  })

  // Хариултын зураг: нэрийг нь асуултаа хадгалахдаа хамт илгээнэ
  router.post('/option-images', async (req, res) => {
    res.status(201).json({ image: await storage.receive(req, res, 'image') })
  })

  const replaceMusic = async (key, file) => {
    const previous = (await loadSettings(db))(key)
    await db.run(SAVE_SETTING, key, file)
    await storage.remove([previous])
  }
  for (const [path, key] of [['/music', 'music'], ['/agent-music', 'agent_music']]) {
    router.post(path, async (req, res) => {
      await replaceMusic(key, await storage.receive(req, res, 'audio'))
      res.status(201).json({ ok: true })
    })
    router.delete(path, async (req, res) => {
      await replaceMusic(key, '')
      res.json({ ok: true })
    })
  }

  router.post('/videos', async (req, res) => {
    const name = clean(req.query.name).slice(0, 100) || 'Бичлэг'
    const { id } = await db.run('INSERT INTO videos (name, file) VALUES (?, ?)', name, await storage.receive(req, res, 'video'))
    res.status(201).json({ id })
  })

  router.delete('/videos/:id', async (req, res) => {
    const id = Number(req.params.id) || 0
    const file = await db.transaction(async (tx) => {
      const [videos, settingRows] = await tx.read(['SELECT * FROM videos ORDER BY id'], ['SELECT * FROM settings'])
      const video = videos.find((v) => v.id === id)
      if (!video) throw new HttpError(404, 'Бичлэг олдсонгүй.')
      const dub = dubState(videos, settingsFrom(settingRows))
      await tx.writeAll(['DELETE FROM videos WHERE id = ?', id], ...(dub.videoId === id ? [[SAVE_SETTING, 'dub_playing', ''], [SAVE_SETTING, 'dub_view', 'menu']] : []))
      return video.file
    })
    await storage.remove([file])
    res.json({ ok: true })
  })

  router.patch('/dub', async (req, res) => {
    const { videoId, playing, muted, restart, reveal, start, menu, reset } = req.body ?? {}
    await db.transaction(async (tx) => {
      const [videos, settingRows] = await tx.read(['SELECT * FROM videos ORDER BY id'], ['SELECT * FROM settings'])
      const { run, revealed, played } = dubState(videos, settingsFrom(settingRows))
      if (!videos.length && (playing || restart)) throw new HttpError(409, 'Эхлээд бичлэг оруулна уу.')
      if ([videoId, reveal].some((id) => id !== undefined && !videos.some((v) => v.id === id))) throw new HttpError(404, 'Бичлэг олдсонгүй.')
      const changes = []
      if (muted !== undefined) changes.push(['dub_muted', muted ? '1' : ''])
      if (videoId !== undefined) {
        changes.push(['dub_video', String(videoId)], ['dub_played', JSON.stringify([...new Set([...played, videoId])])])
      }
      if (playing !== undefined) changes.push(['dub_playing', playing ? '1' : ''])
      if (videoId !== undefined || restart) changes.push(['dub_run', String(run + 1)], ['dub_playing', '1'])
      if (playing || restart || videoId !== undefined) changes.push(['dub_view', 'video'])
      if (reveal !== undefined) changes.push(['dub_cards', JSON.stringify([...new Set([...revealed, reveal])])])
      if (start) changes.push(['dub_started', '1'])
      if (menu || reset) changes.push(['dub_view', 'menu'], ['dub_playing', ''])
      if (reset) changes.push(['dub_cards', '[]'], ['dub_played', '[]'], ['dub_started', ''])
      await tx.writeAll(...changes.map(([key, value]) => [SAVE_SETTING, key, value]))
    })
    res.json({ ok: true })
  })

  return router
}

export function dubState(videos, setting) {
  const selected = videos.find((v) => v.id === Number(setting('dub_video', '0'))) ?? videos[0]
  return {
    videos: videos.map((v) => ({ id: v.id, name: v.name, url: `/images/${v.file}` })),
    videoId: selected?.id ?? null,
    view: selected ? setting('dub_view', 'menu') : 'menu',
    revealed: JSON.parse(setting('dub_cards', '[]')),
    started: setting('dub_started') === '1', // багууд сонгож дууссан: илэрсэн картыг дарахад тоглоно
    played: JSON.parse(setting('dub_played', '[]')),
    playing: setting('dub_playing') === '1',
    muted: setting('dub_muted', '1') === '1',
    run: Number(setting('dub_run', '0')), // өсөх бүрд тайзны дэлгэц бичлэгийг эхнээс нь тоглуулна
  }
}

/** Хавтсан дахь бичлэгүүдээс ижил нэртэй нь ороогүйг нэмнэ */
export async function importVideos(db, storage, videosDir) {
  if (!existsSync(videosDir)) return
  const known = new Set((await db.all('SELECT name FROM videos')).map((v) => keyOf(v.name)))
  for (const source of readdirSync(videosDir).sort()) {
    const { name: fileName, ext } = parse(source)
    const name = clean(fileName)
    const extension = ext.slice(1).toLowerCase()
    if (!['mp4', 'webm'].includes(extension) || known.has(keyOf(name))) continue
    const file = await storage.importFile(join(videosDir, source), extension)
    await db.run('INSERT INTO videos (name, file) VALUES (?, ?)', name, file)
  }
}
