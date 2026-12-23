/** Файлын нэр, content-type-д итгэхгүй, эхний byte-уудаар нь төрлийг танина. Хөтөч, сервер хоёул ашиглана. */
const text = (data, from, to) => String.fromCharCode(...data.subarray(from, to))
const hex = (data, from, to) => [...data.subarray(from, to)].map((b) => b.toString(16).padStart(2, '0')).join('')

function imageExtension(data) {
  if (hex(data, 0, 3) === 'ffd8ff') return 'jpg'
  if (hex(data, 0, 4) === '89504e47') return 'png'
  if (text(data, 0, 4) === 'GIF8') return 'gif'
  if (text(data, 0, 4) === 'RIFF' && text(data, 8, 12) === 'WEBP') return 'webp'
  return null
}

function audioExtension(data) {
  if (text(data, 0, 3) === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0)) return 'mp3'
  if (text(data, 4, 8) === 'ftyp') return 'm4a'
  if (text(data, 0, 4) === 'RIFF' && text(data, 8, 12) === 'WAVE') return 'wav'
  if (text(data, 0, 4) === 'OggS') return 'ogg'
  return null
}

function videoExtension(data) {
  if (text(data, 4, 8) === 'ftyp') return 'mp4'
  if (hex(data, 0, 4) === '1a45dfa3') return 'webm'
  return null
}

const MB = 1024 * 1024
export const MEDIA_FILE = /^[0-9a-f]{24}\.(jpg|png|gif|webp|mp3|m4a|wav|ogg|mp4|webm)$/
export const MEDIA = {
  image: { extensionOf: imageExtension, maxBytes: 25 * MB, error: 'JPG, PNG, WEBP эсвэл GIF зураг оруулна уу.' },
  audio: { extensionOf: audioExtension, maxBytes: 25 * MB, error: 'MP3, M4A, WAV эсвэл OGG ая оруулна уу.' },
  video: { extensionOf: videoExtension, maxBytes: 500 * MB, error: 'MP4 эсвэл WEBM бичлэг оруулна уу.' },
}
