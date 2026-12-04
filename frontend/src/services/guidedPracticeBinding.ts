import type { Problem } from '@/types'
import { workspaceStorageKey } from './deepTutorCapabilities'

const GUIDED_BINDING_KEY = workspaceStorageKey('algocoach.guidedPracticeBinding')
const MAX_BINDINGS = 12

interface StoredBinding {
  scope: string
  problem: Problem
}

function scopeKey(sessionId: string, stageId: string): string {
  return `${sessionId}::${stageId}`
}

/**
 * The bound LeetCode problem for one lesson stage. The statement is dropped
 * because the code panel only needs the title, templates, and sample input.
 */
function toStoredProblem(problem: Problem): Problem {
  return {
    id: problem.id,
    platform: 'LEETCODE',
    platformId: problem.platformId,
    title: problem.title,
    titleCn: problem.titleCn,
    difficulty: problem.difficulty,
    contentHtml: '',
    topics: problem.topics,
    codeSnippets: problem.codeSnippets,
    sampleTestCases: problem.sampleTestCases,
    contestNumber: problem.contestNumber,
    dailyQuestion: problem.dailyQuestion,
    accepted: problem.accepted,
  }
}

function isStoredProblem(value: unknown): value is Problem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const problem = value as Partial<Problem>
  return problem.platform === 'LEETCODE'
    && typeof problem.id === 'string'
    && typeof problem.platformId === 'string' && problem.platformId.length > 0
    && typeof problem.title === 'string'
    && (problem.difficulty === 'EASY' || problem.difficulty === 'MEDIUM' || problem.difficulty === 'HARD')
    && typeof problem.contentHtml === 'string'
    && Array.isArray(problem.topics) && problem.topics.every(topic => typeof topic === 'string')
    && Array.isArray(problem.codeSnippets)
    && problem.codeSnippets.every(snippet => Boolean(snippet)
      && typeof snippet.lang === 'string' && typeof snippet.code === 'string')
    && typeof problem.sampleTestCases === 'string'
}

function readBindings(): StoredBinding[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(window.localStorage.getItem(GUIDED_BINDING_KEY) ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const bindings: StoredBinding[] = []
  for (const value of parsed) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const { scope, problem } = value as { scope?: unknown; problem?: unknown }
    if (typeof scope === 'string' && isStoredProblem(problem)) bindings.push({ scope, problem })
    if (bindings.length >= MAX_BINDINGS) break
  }
  return bindings
}

export function readGuidedBinding(sessionId: string, stageId: string): Problem | null {
  const scope = scopeKey(sessionId, stageId)
  return readBindings().find(entry => entry.scope === scope)?.problem ?? null
}

/** Latest binding wins; older lessons fall off after `MAX_BINDINGS` entries. */
export function saveGuidedBinding(sessionId: string, stageId: string, problem: Problem): void {
  const scope = scopeKey(sessionId, stageId)
  const next = [{ scope, problem: toStoredProblem(problem) }, ...readBindings().filter(entry => entry.scope !== scope)]
    .slice(0, MAX_BINDINGS)
  try {
    window.localStorage.setItem(GUIDED_BINDING_KEY, JSON.stringify(next))
  } catch {
    /* local storage is optional */
  }
}
