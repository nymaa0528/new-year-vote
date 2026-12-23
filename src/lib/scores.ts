import type { TeamScore } from './types'

export const teamName = ({ name, table }: TeamScore) => name || `${table}-р ширээ`

/** Их оноотойгоос нь эхэлнэ. Тэнцсэн багууд ижил байр эзэлнэ. */
export const rankTeams = (teams: TeamScore[]) =>
  [...teams]
    .sort((a, b) => b.total - a.total || a.table - b.table)
    .map((team) => ({ team, rank: 1 + teams.filter((other) => other.total > team.total).length }))
