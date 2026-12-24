import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { lanAddress } from './util.js'

export function cameraCerts(dataDir) {
  mkdirSync(dataDir, { recursive: true })
  const keyPath = join(dataDir, 'camera-key.pem')
  const certPath = join(dataDir, 'camera-cert.pem')
  const metaPath = join(dataDir, 'camera-cert.json')
  const ip = lanAddress()
  let meta = null
  try {
    meta = JSON.parse(readFileSync(metaPath, 'utf8'))
  } catch {}
  if (!existsSync(keyPath) || !existsSync(certPath) || meta?.ip !== ip) {
    const alt = ip === 'localhost' ? 'DNS:localhost,IP:127.0.0.1' : `DNS:localhost,IP:127.0.0.1,IP:${ip}`
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048',
      '-keyout', keyPath, '-out', certPath,
      '-days', '365', '-nodes',
      '-subj', '/CN=new-year-vote',
      '-addext', `subjectAltName=${alt}`,
    ], { stdio: 'ignore' })
    writeFileSync(metaPath, JSON.stringify({ ip }))
  }
  return { key: readFileSync(keyPath), cert: readFileSync(certPath) }
}
