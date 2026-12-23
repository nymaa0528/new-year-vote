import type { Member } from '../../lib/types'

export const squash = (name: string) => name.normalize('NFC').toLowerCase().replace(/\s/g, '')
export const teamNamesOf = (members: Member[]) => [...new Set(members.map((m) => m.team).filter((team) => team !== null))]

/** “BizOps:” мөр нь баг, түүний доорх мөрүүд нь гишүүд */
export function parseTeams(text: string) {
  const teams: { name: string; members: string[] }[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.endsWith(':')) teams.push({ name: line.slice(0, -1).trim(), members: [] })
    else if (!teams.length) throw new Error(`“${line}”-ийн өмнө багийн нэрийг “:”-тэй бичнэ үү.`)
    else teams.at(-1)!.members.push(line)
  }
  return teams
}

export const formatTeams = (members: Member[]) =>
  teamNamesOf(members).map((team) => [`${team}:`, ...members.filter((m) => m.team === team).map((m) => m.name)].join('\n')).join('\n')

/** “Б.Болд, 1” мөрийг нэр, ширээ болгоно. Ширээгүй бол хүн өөрөө сонгоно. */
export const parseMembers = (text: string) =>
  text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const match = line.match(/^(.*?)\s*[,\t]\s*(\d+)$/)
    return match ? { name: match[1], table: Number(match[2]) } : { name: line, table: null }
  })

export const formatMembers = (members: Member[]) =>
  members.map((m) => (m.assignedTable ? `${m.name}, ${m.assignedTable}` : m.name)).join('\n')
