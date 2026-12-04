import { workspaceStorageKey } from './deepTutorCapabilities'

const LAST_ROUTE_KEY = workspaceStorageKey('algocoach.lastRoute')
const MAX_ROUTE_LENGTH = 300

function isRestorableRoute(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 1
    && value.length <= MAX_ROUTE_LENGTH
    && value.startsWith('/')
    && !value.startsWith('//')
}

/** Last in-app page, or `null` when nothing usable is stored. */
export function readLastRoute(): string | null {
  try {
    const saved = window.localStorage.getItem(LAST_ROUTE_KEY)
    return isRestorableRoute(saved) ? saved : null
  } catch {
    return null
  }
}

/** Persist the page the learner is on; `/` is transient and never stored. */
export function saveLastRoute(pathname: string): void {
  if (pathname === '/' || !isRestorableRoute(pathname)) return
  try {
    window.localStorage.setItem(LAST_ROUTE_KEY, pathname)
  } catch {
    /* local storage is optional */
  }
}
