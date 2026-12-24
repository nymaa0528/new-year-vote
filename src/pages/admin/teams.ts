import type { Member } from '../../lib/types'

export const squash = (name: string) => name.normalize('NFC').toLowerCase().replace(/\s/g, '')
export const teamNamesOf = (members: Member[]) => [...new Set(members.map((m) => m.team).filter((team) => team !== null))]

/** “Б.Болд, 1” мөрийг нэр, ширээ болгоно. Ширээгүй бол хүн өөрөө сонгоно. */
export const parseMembers = (text: string) =>
  text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const match = line.match(/^(.*?)\s*[,\t]\s*(\d+)$/)
    return match ? { name: match[1], table: Number(match[2]) } : { name: line, table: null }
  })
