import { workspaceStorageKey } from './deepTutorCapabilities'

export type ProblemListScrollSlot = 'workspace' | 'guided' | 'statement' | 'chat' | 'outline' | 'conversation'

const PROBLEM_LIST_SCROLL_KEYS: Record<ProblemListScrollSlot, string> = {
  workspace: workspaceStorageKey('algocoach.problemListScroll'),
  guided: workspaceStorageKey('algocoach.guidedProblemListScroll'),
  statement: workspaceStorageKey('algocoach.problemStatementScroll'),
  chat: workspaceStorageKey('algocoach.chatScroll'),
  outline: workspaceStorageKey('algocoach.guidedOutlineScroll'),
  conversation: workspaceStorageKey('algocoach.guidedConversationScroll'),
}

export interface ProblemListScrollMemory {
  /** Identity of the list the offset belongs to. */
  key: string
  top: number
}

export function readProblemListScroll(slot: ProblemListScrollSlot = 'workspace'): ProblemListScrollMemory | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(window.localStorage.getItem(PROBLEM_LIST_SCROLL_KEYS[slot]) ?? 'null')
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const { key, top } = parsed as { key?: unknown; top?: unknown }
  if (typeof key !== 'string' || typeof top !== 'number' || !Number.isFinite(top) || top < 0) return null
  return { key, top: Math.floor(top) }
}

export function saveProblemListScroll(memory: ProblemListScrollMemory, slot: ProblemListScrollSlot = 'workspace'): void {
  try {
    window.localStorage.setItem(PROBLEM_LIST_SCROLL_KEYS[slot], JSON.stringify(memory))
  } catch {
    /* local storage is optional */
  }
}
