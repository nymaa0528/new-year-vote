import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { getPayloadFromClientToken } from '@vercel/blob/client'
import handler from '../api/index.js'
import { blobStorage } from '../server/storage.js'

const storage = blobStorage('vercel_blob_rw_StoreId123_secret')
const name = (extension) => `${'a1'.repeat(12)}.${extension}`
const askToken = (pathname, clientPayload) =>
  storage.issueUploadToken({ body: { type: 'blob.generate-client-token', payload: { pathname, clientPayload, multipart: false } } })

test('Blob: зөвхөн зөв нэртэй медиа файлд оруулах эрх өгнө', async () => {
  const { clientToken } = await askToken(name('mp4'), 'video')
  const payload = getPayloadFromClientToken(clientToken)
  assert.equal(payload.pathname, name('mp4'))
  assert.equal(payload.maximumSizeInBytes, 500 * 1024 * 1024)
  assert.equal(payload.addRandomSuffix, false)
  await assert.rejects(askToken('index.html', 'image'), { status: 400 })
  await assert.rejects(askToken(name('png'), '__proto__'), { status: 400 })
})

test('Blob: орсон файлын агуулга өргөтгөлтэйгээ таарахгүй бол устгаж, татгалзана', async (t) => {
  const deleted = []
  let content = Buffer.from('89504e470d0a1a0a00000000', 'hex')
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (init?.method === 'POST') {
      deleted.push(...JSON.parse(init.body).urls)
      return Response.json({})
    }
    assert.equal(String(url), `https://storeid123.public.blob.vercel-storage.com/${name('png')}`)
    return new Response(content, { status: 206 })
  })
  const receive = (file) => storage.receive({ body: { file } }, null, 'image')
  assert.equal(await receive(name('png')), name('png'))
  assert.deepEqual(deleted, [])
  content = Buffer.from('<svg onload="alert(1)"/>')
  await assert.rejects(receive(name('png')), { status: 400 })
  assert.equal(deleted.length, 1)
  await assert.rejects(receive('../vote.db'), { status: 400 })
})

test('Vercel: тохиргоо дутуу бол нууц мэдээлэлгүй алдаа өгнө', async (t) => {
  t.mock.method(console, 'error', () => {})
  const server = createServer(handler).listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const res = await fetch(`http://localhost:${server.address().port}/api/me`)
  assert.equal(res.status, 500)
  assert.match((await res.json()).error, /тохиргоо дутуу/)
  server.close()
})
