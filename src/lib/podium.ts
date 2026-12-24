import type { Place, Question, Result } from './types'

/** Санал тэнцвэл байраа хуваалцана, дараагийн байр алгасагдахгүй: 1, 1, 2, 3. Санал аваагүй нь байр эзлэхгүй. */
export function placedResults(question: Question): { result: Result; place: Place }[] {
  const counts = [...new Set(question.results.map((r) => r.votes))].sort((a, b) => b - a)
  return question.results
    .filter((r) => r.votes > 0)
    .map((result) => ({ result, place: 1 + counts.indexOf(result.votes) }))
    .filter((r): r is { result: Result; place: Place } => r.place <= 3)
}

/** 3-р байраас эхэлж зарлана */
export function nextPlace(question: Question, current: Place | null) {
  const places = placedResults(question).map((r) => r.place)
  return ([3, 2, 1] as const).find((place) => places.includes(place) && (current === null || place < current))
}
