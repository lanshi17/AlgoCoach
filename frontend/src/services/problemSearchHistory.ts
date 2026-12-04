import { workspaceStorageKey } from './deepTutorCapabilities'

const PROBLEM_SEARCH_HISTORY_KEY = workspaceStorageKey('algocoach.problemSearchHistory')

export const MAX_PROBLEM_SEARCH_HISTORY = 8
const MAX_SEARCH_TERM_LENGTH = 60

/** Recent problem-search keywords, newest first. */
export function readProblemSearchHistory(): string[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(window.localStorage.getItem(PROBLEM_SEARCH_HISTORY_KEY) ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const history: string[] = []
  for (const value of parsed) {
    const term = normalizeTerm(value)
    if (term && !history.includes(term)) history.push(term)
    if (history.length >= MAX_PROBLEM_SEARCH_HISTORY) break
  }
  return history
}

/** Move `term` to the front of the history and persist it. */
export function rememberProblemSearch(term: string): string[] {
  const normalized = normalizeTerm(term)
  const history = readProblemSearchHistory()
  if (!normalized) return history
  const next = [normalized, ...history.filter(item => item !== normalized)]
    .slice(0, MAX_PROBLEM_SEARCH_HISTORY)
  try {
    window.localStorage.setItem(PROBLEM_SEARCH_HISTORY_KEY, JSON.stringify(next))
  } catch {
    /* local storage is optional */
  }
  return next
}

export function clearProblemSearchHistory(): void {
  try {
    window.localStorage.removeItem(PROBLEM_SEARCH_HISTORY_KEY)
  } catch {
    /* local storage is optional */
  }
}

function normalizeTerm(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, MAX_SEARCH_TERM_LENGTH)
}
