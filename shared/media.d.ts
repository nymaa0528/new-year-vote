export type MediaKind = 'image' | 'audio' | 'video'
export const MEDIA_FILE: RegExp
export const MEDIA: Record<MediaKind, {
  extensionOf(data: Uint8Array): string | null
  maxBytes: number
  error: string
}>
