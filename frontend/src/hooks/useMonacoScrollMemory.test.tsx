import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workspaceStorageKey } from '@/services/deepTutorCapabilities'
import { readEditorScroll, saveEditorScroll } from '@/services/editorScroll'
import { useMonacoScrollMemory, type ScrollableMonacoEditor } from './useMonacoScrollMemory'

const RAW_KEY = workspaceStorageKey('algocoach.editorScroll')

function createFakeEditor(initialTop = 0) {
  let top = initialTop
  let listener: (() => void) | null = null
  const editor: ScrollableMonacoEditor = {
    getScrollTop: () => top,
    setScrollTop: vi.fn((value: number) => { top = value }),
    onDidScrollChange: vi.fn((next: () => void) => {
      listener = next
      return { dispose: () => { listener = null } }
    }),
  }
  return {
    editor,
    scrollTo: (value: number) => { top = value; listener?.() },
  }
}

function Harness({ docKey, editor }: { docKey: string; editor: ScrollableMonacoEditor }) {
  const attach = useMonacoScrollMemory(docKey)
  return <button type="button" onClick={() => attach(editor)}>挂载编辑器</button>
}

async function renderHarness(initial: { docKey: string; editor: ScrollableMonacoEditor }) {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  await act(async () => {
    root.render(<Harness docKey={initial.docKey} editor={initial.editor} />)
  })
  await act(async () => {
    element.querySelector('button')!.click()
    await new Promise(resolve => setTimeout(resolve, 30))
  })
  return {
    element,
    root,
    switchKey: async (docKey: string) => {
      await act(async () => {
        root.render(<Harness docKey={docKey} editor={initial.editor} />)
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
    },
  }
}

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
  document.body.innerHTML = ''
})

it('restores the remembered offset on mount and stores the new one on unmount', async () => {
  saveEditorScroll('workspace:leetcode:two-sum:cpp', 88)
  const fake = createFakeEditor()
  const { element, root } = await renderHarness({ docKey: 'workspace:leetcode:two-sum:cpp', editor: fake.editor })
  expect(fake.editor.setScrollTop).toHaveBeenCalledWith(88)

  await act(async () => { fake.scrollTo(140) })
  await act(async () => root.unmount())
  element.remove()
  expect(readEditorScroll('workspace:leetcode:two-sum:cpp')).toBe(140)
})

it('restores the offset for the document it switches to', async () => {
  saveEditorScroll('guided:lesson-1:stage-2:java', 64)
  const fake = createFakeEditor()
  const { element, root, switchKey } = await renderHarness({ docKey: 'workspace:untitled:python3', editor: fake.editor })
  await switchKey('guided:lesson-1:stage-2:java')
  expect(fake.editor.setScrollTop).toHaveBeenLastCalledWith(64)
  await act(async () => root.unmount())
  element.remove()
})

it('writes after scrolling settles and ignores invalid offsets', async () => {
  const fake = createFakeEditor()
  const { element, root } = await renderHarness({ docKey: 'workspace:untitled:rust', editor: fake.editor })
  await act(async () => {
    fake.scrollTo(72)
    await new Promise(resolve => setTimeout(resolve, 260))
  })
  expect(readEditorScroll('workspace:untitled:rust')).toBe(72)
  expect(() => saveEditorScroll('workspace:untitled:rust', -5)).not.toThrow()
  expect(readEditorScroll('workspace:untitled:rust')).toBe(72)
  await act(async () => root.unmount())
  element.remove()
})

it('keeps at most thirty documents', () => {
  for (let index = 0; index < 35; index += 1) saveEditorScroll(`doc-${index}`, index)
  const stored = JSON.parse(window.localStorage.getItem(RAW_KEY) ?? '[]') as Array<{ key: string }>
  expect(stored).toHaveLength(30)
  expect(stored[0].key).toBe('doc-34')
  expect(readEditorScroll('doc-34')).toBe(34)
})
