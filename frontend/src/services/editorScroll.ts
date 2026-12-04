import { workspaceStorageKey } from './deepTutorCapabilities'

const EDITOR_SCROLL_KEY = workspaceStorageKey('algocoach.editorScroll')
const MAX_ENTRIES = 30

interface ScrollEntry {
  key: string
  top: number
}

function readEntries(): ScrollEntry[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(window.localStorage.getItem(EDITOR_SCROLL_KEY) ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const entries: ScrollEntry[] = []
  for (const value of parsed) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const { key, top } = value as { key?: unknown; top?: unknown }
    if (typeof key !== 'string' || !key || typeof top !== 'number' || !Number.isFinite(top) || top < 0) continue
    entries.push({ key, top: Math.floor(top) })
    if (entries.length >= MAX_ENTRIES) break
  }
  return entries
}

/** Vertical scroll offset of the document identified by `key`, 0 when unknown. */
export function readEditorScroll(key: string): number {
  return readEntries().find(entry => entry.key === key)?.top ?? 0
}

/** Latest document wins; older documents fall off after `MAX_ENTRIES` entries. */
export function saveEditorScroll(key: string, top: number): void {
  if (!key || !Number.isFinite(top) || top < 0) return
  const next = [{ key, top: Math.floor(top) }, ...readEntries().filter(entry => entry.key !== key)]
    .slice(0, MAX_ENTRIES)
  try {
    window.localStorage.setItem(EDITOR_SCROLL_KEY, JSON.stringify(next))
  } catch {
    /* local storage is optional */
  }
}
