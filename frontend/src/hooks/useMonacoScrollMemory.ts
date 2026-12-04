import { useCallback, useEffect, useRef } from 'react'
import { readEditorScroll, saveEditorScroll } from '@/services/editorScroll'

/** The subset of Monaco's editor API needed to remember a scroll offset. */
export interface ScrollableMonacoEditor {
  getScrollTop(): number
  setScrollTop(value: number): void
  onDidScrollChange(listener: () => void): { dispose(): void }
}

/**
 * Keeps a Monaco editor's vertical offset per document key: restores it when
 * the document or editor (re)mounts and writes it back after scrolling, on
 * document switch, and on unmount.
 */
export function useMonacoScrollMemory(key: string) {
  const editorRef = useRef<ScrollableMonacoEditor | null>(null)
  const keyRef = useRef(key)
  keyRef.current = key
  const timerRef = useRef<number | null>(null)
  const pendingRef = useRef<{ key: string; top: number } | null>(null)
  const subscriptionRef = useRef<{ dispose(): void } | null>(null)

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const pending = pendingRef.current
    pendingRef.current = null
    if (pending) saveEditorScroll(pending.key, pending.top)
  }, [])

  const attach = useCallback((editor: ScrollableMonacoEditor) => {
    subscriptionRef.current?.dispose()
    editorRef.current = editor
    subscriptionRef.current = editor.onDidScrollChange(() => {
      pendingRef.current = { key: keyRef.current, top: editor.getScrollTop() }
      if (timerRef.current === null) timerRef.current = window.setTimeout(flush, 200)
    })
    window.requestAnimationFrame(() => editor.setScrollTop(readEditorScroll(keyRef.current)))
  }, [flush])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    flush()
    const frame = window.requestAnimationFrame(() => editor.setScrollTop(readEditorScroll(key)))
    return () => window.cancelAnimationFrame(frame)
  }, [key, flush])

  useEffect(() => () => {
    flush()
    subscriptionRef.current?.dispose()
    subscriptionRef.current = null
  }, [flush])

  return attach
}
