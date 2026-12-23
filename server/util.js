import { createHash } from 'node:crypto'
import { networkInterfaces } from 'node:os'

export const DAY = 24 * 60 * 60 * 1000

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** Утаснууд холбогдох Wi-Fi хаяг. VPN-ийн interface-ээс өмнө en/eth/wl-ийг сонгоно. */
export function lanAddress() {
  const all = Object.entries(networkInterfaces()).flatMap(([name, addrs]) =>
    addrs.filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, address: a.address })),
  )
  return (all.find((a) => /^(en|eth|wl|wi-?fi)/i.test(a.name)) ?? all[0])?.address ?? 'localhost'
}

export const clean = (value) => (typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '')
/** "Бат", " бат " хоёрыг нэг гэж үзэх түлхүүр */
export const keyOf = (value) => clean(value).toLowerCase()
export const sha = (value) => createHash('sha256').update(String(value)).digest()

export function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, value] = part.trim().split('=')
    if (key === name) return value
  }
}

export const setCookie = (req, res, name, value) =>
  res.cookie(name, value, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 30 * DAY })
