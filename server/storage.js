import { randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, renameSync, rmSync } from 'node:fs'
import { copyFile, open, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { del, put } from '@vercel/blob'
import { handleUpload } from '@vercel/blob/client'
import express from 'express'
import { MEDIA, MEDIA_FILE } from '../shared/media.js'
import { DAY, HttpError } from './util.js'

const newFile = (extension) => `${randomBytes(12).toString('hex')}.${extension}`

async function headOf(path) {
  const file = await open(path)
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(12), 0, 12, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await file.close()
  }
}

function checkedExtension(kind, head) {
  const extension = MEDIA[kind].extensionOf(head)
  if (!extension) throw new HttpError(400, MEDIA[kind].error)
  return extension
}

export function diskStorage(dir) {
  mkdirSync(dir, { recursive: true })
  const readBody = express.raw({ type: () => true, limit: MEDIA.image.maxBytes })

  return {
    kind: 'disk',
    serve: express.static(dir, { maxAge: 30 * DAY, immutable: true }),
    remove: async (files) => files.filter(Boolean).forEach((file) => rmSync(join(dir, file), { force: true })),
    async importFile(path, extension) {
      const file = newFile(extension)
      await copyFile(path, join(dir, file))
      return file
    },
    async receive(req, res, kind) {
      if (kind === 'video') return this.receiveStream(req, kind)
      await new Promise((resolve, reject) => readBody(req, res, (error) => (error ? reject(error) : resolve())))
      const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
      const file = newFile(checkedExtension(kind, data))
      await writeFile(join(dir, file), data)
      return file
    },
    // Бичлэг том байдаг тул санах ойд хураахгүй, шууд диск рүү урсгана
    async receiveStream(req, kind) {
      const upload = join(dir, newFile('upload'))
      try {
        await pipeline(req, createWriteStream(upload))
        const file = newFile(checkedExtension(kind, await headOf(upload)))
        renameSync(upload, join(dir, file))
        return file
      } finally {
        rmSync(upload, { force: true })
      }
    },
  }
}

const CONTENT_TYPES = ['image/*', 'audio/*', 'video/*']

/** Файл хөтчөөс шууд Blob руу орно: Vercel-ийн функц 4.5 MB-аас том хүсэлт авдаггүй */
export function blobStorage(token) {
  const storeId = token.split('_')[3]?.toLowerCase()
  if (!storeId) throw new Error('BLOB_READ_WRITE_TOKEN буруу байна.')
  const baseUrl = `https://${storeId}.public.blob.vercel-storage.com`
  const remove = async (files) => {
    const urls = files.filter(Boolean).map((file) => `${baseUrl}/${file}`)
    if (urls.length) await del(urls, { token })
  }

  return {
    kind: 'blob',
    remove,
    serve(req, res, next) {
      const file = req.path.slice(1)
      if (!MEDIA_FILE.test(file)) return next()
      res.set('cache-control', 'private, max-age=86400').redirect(`${baseUrl}/${file}`)
    },
    async importFile(path, extension) {
      const file = newFile(extension)
      await put(file, createReadStream(path), { access: 'public', token, addRandomSuffix: false, multipart: true })
      return file
    },
    issueUploadToken: (req) =>
      handleUpload({
        token,
        request: req,
        body: req.body,
        onBeforeGenerateToken: async (pathname, kind) => {
          if (!MEDIA_FILE.test(pathname) || !Object.hasOwn(MEDIA, kind)) throw new HttpError(400, 'Файлын төрөл буруу байна.')
          return { allowedContentTypes: CONTENT_TYPES, maximumSizeInBytes: MEDIA[kind].maxBytes, addRandomSuffix: false }
        },
      }),
    /** Хөтөч оруулж дууссан файлын нэрээ илгээнэ, агуулгыг нь энд шалгана */
    async receive(req, res, kind) {
      const file = req.body?.file
      if (typeof file !== 'string' || !MEDIA_FILE.test(file)) throw new HttpError(400, MEDIA[kind].error)
      const response = await fetch(`${baseUrl}/${file}`, { headers: { range: 'bytes=0-11' } })
      if (!response.ok) throw new HttpError(400, 'Файл бүрэн орсонгүй. Дахин оролдоно уу.')
      const reader = response.body.getReader()
      const { value } = await reader.read()
      await reader.cancel()
      if (MEDIA[kind].extensionOf(value ?? new Uint8Array()) !== file.split('.')[1]) {
        await remove([file])
        throw new HttpError(400, MEDIA[kind].error)
      }
      return file
    },
  }
}
