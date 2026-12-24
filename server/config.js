import { fileURLToPath } from 'node:url'

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url))
const { env } = process

export const port = Number(env.PORT) || 3000
export const httpsPort = Number(env.HTTPS_PORT) || port + 443

/** Turso, Blob тохируулсан бол тэднийг, үгүй бол data хавтсыг ашиглана */
export const stores = {
  dbUrl: env.TURSO_DATABASE_URL,
  dbToken: env.TURSO_AUTH_TOKEN,
  dbPath: path('data/vote.db'),
  blobToken: env.BLOB_READ_WRITE_TOKEN,
  imagesDir: path('data/images'),
}

export const seedFiles = { rosterPath: path('members.json'), videosDir: path('videos') }

export const access = {
  adminPassword: env.ADMIN_PASSWORD,
  publicUrl: env.PUBLIC_URL || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`),
}
