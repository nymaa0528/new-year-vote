import { MEDIA, type MediaKind } from '../../shared/media.js'

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
export const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : undefined)

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const isFile = body instanceof Blob
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body && !isFile ? { 'content-type': 'application/json' } : {},
      body: isFile ? body : body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Сервертэй холбогдсонгүй. Wi-Fi холболтоо шалгана уу.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? 'Алдаа гарлаа. Дахин оролдоно уу.', res.status)
  return data
}

const randomName = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Локал сервер рүү файлыг шууд, Vercel дээр Blob руу оруулаад нэрийг нь илгээнэ */
export async function uploadMedia<T>(uploads: 'disk' | 'blob', kind: MediaKind, path: string, file: File): Promise<T> {
  if (uploads === 'disk') return api<T>('POST', path, file)
  const { extensionOf, maxBytes, error } = MEDIA[kind]
  const extension = extensionOf(new Uint8Array(await file.slice(0, 12).arrayBuffer()))
  if (!extension) throw new ApiError(error)
  if (file.size > maxBytes) throw new ApiError(`Файл хэт том байна. ${maxBytes / 1024 / 1024} MB-аас бага байх ёстой.`)
  const { upload } = await import('@vercel/blob/client')
  let name: string
  try {
    name = (await upload(`${randomName()}.${extension}`, file, {
      access: 'public',
      handleUploadUrl: '/api/admin/uploads',
      clientPayload: kind,
      multipart: file.size > 5 * 1024 * 1024,
    })).pathname
  } catch {
    throw new ApiError('Файл орсонгүй. Сүлжээгээ шалгаад дахин оролдоно уу.')
  }
  return api<T>('POST', path, { file: name })
}
