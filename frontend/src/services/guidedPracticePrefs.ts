import { workspaceStorageKey } from './deepTutorCapabilities'

const GUIDED_PRACTICE_OPEN_KEY = workspaceStorageKey('algocoach.guidedPracticeOpen')

/** Whether the "LeetCode 实战" picker was expanded last time. */
export function readGuidedPracticeOpen(): boolean {
  try {
    return window.localStorage.getItem(GUIDED_PRACTICE_OPEN_KEY) === '1'
  } catch {
    return false
  }
}

export function saveGuidedPracticeOpen(open: boolean): void {
  try {
    if (open) window.localStorage.setItem(GUIDED_PRACTICE_OPEN_KEY, '1')
    else window.localStorage.removeItem(GUIDED_PRACTICE_OPEN_KEY)
  } catch {
    /* local storage is optional */
  }
}
