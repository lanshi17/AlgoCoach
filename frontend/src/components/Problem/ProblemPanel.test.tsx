import React, { act, Profiler } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { leetcodeService } from '@/services/leetcodeService'
import { hduService } from '@/services/hduService'
import { agentService } from '@/services/agentService'
import { OPEN_COACH_EVENT, takeTurnCapability } from '@/services/deepTutorCapabilities'
import { useAppStore } from '@/stores/useAppStore'
import { readProblemPickerPrefs, saveProblemPickerPrefs } from '@/services/problemPickerPrefs'
import { readProblemSearchHistory, rememberProblemSearch } from '@/services/problemSearchHistory'
import { readProblemListScroll } from '@/services/problemListScroll'
import type { Problem } from '@/types'
import ProblemPanel from './ProblemPanel'

const first: Problem = {
  id: '1', platform: 'LEETCODE', platformId: 'one', title: 'First problem', difficulty: 'EASY',
  contentHtml: '', topics: [], sampleTestCases: '', codeSnippets: [],
}

it('leaves platform login to Settings instead of repeating the entry in the picker', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  await act(async () => root.render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>,
  ))
  expect(element.querySelectorAll('a[href="/settings/platforms"]')).toHaveLength(0)
  act(() => root.unmount())
  element.remove()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

it('ignores an old detail response after the user changes platforms', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [first], total: 1, pageSize: 50 })
  vi.spyOn(hduService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 100 })
  let resolveDetail!: (problem: Problem) => void
  vi.spyOn(leetcodeService, 'getProblem').mockReturnValue(new Promise(resolve => { resolveDetail = resolve }))
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  await act(async () => { root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>) })
  act(() => Array.from(element.querySelectorAll('button')).find(button => button.textContent?.includes('First problem'))!.click())
  const select = element.querySelector<HTMLSelectElement>('select[aria-label="选择题库平台"]')!
  await act(async () => { select.value = 'HDU'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  await act(async () => resolveDetail(first))
  expect(useAppStore.getState().activeProblem).toBeNull()
  expect(select.value).toBe('HDU')
  expect(element.textContent).not.toContain('First problem')
  act(() => root.unmount())
  element.remove()
})

it('renders safe inline and display math in the sanitized statement', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  const problem: Problem = {
    ...first,
    contentHtml: '<p>Constraint: $0 \\le A \\le 10^8$.</p><p>$$x^2 + y^2 = z^2$$</p><code>$not math$</code><script>window.problemXss = true</script>',
  }
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: problem, mode: 'PREP' }, true)
  vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(problem)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
  })
  expect(element.querySelectorAll('.katex')).toHaveLength(2)
  expect(element.querySelector('.katex-display')).not.toBeNull()
  expect(element.textContent).toContain('not math')
  expect(element.querySelector('code')?.textContent).toBe('$not math$')
  expect(element.querySelector('script')).toBeNull()
  expect((window as Window & { problemXss?: boolean }).problemXss).toBeUndefined()
  await act(async () => root.unmount())
  element.remove()
})

it('does not rerender the problem panel for editor draft updates', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: first, mode: 'PREP' }, true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(first)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  let commits = 0

  await act(async () => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Profiler id="problem" onRender={() => { commits += 1 }}><ProblemPanel /></Profiler>
      </MemoryRouter>,
    )
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  const settledCommits = commits
  act(() => useAppStore.getState().setCode('draft while typing'))

  expect(commits).toBe(settledCommits)
  await act(async () => root.unmount())
  element.remove()
})

it('does not request the problem list while viewing a problem, and loads it when opening the picker', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: first, mode: 'PREP' }, true)
  const listProblems = vi.spyOn(leetcodeService, 'listProblems')
    .mockResolvedValue({ problems: [first], total: 1, pageSize: 50 })
  vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(first)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(listProblems).not.toHaveBeenCalled()

  await act(async () => {
    Array.from(element.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent === '更换题目')!.click()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(listProblems).toHaveBeenCalledTimes(1)
  await act(async () => root.unmount())
  element.remove()
})

it('deduplicates the initial problem list request under React StrictMode', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  const listProblems = vi.spyOn(leetcodeService, 'listProblems')
    .mockResolvedValue({ problems: [first], total: 1, pageSize: 50 })
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(
      <React.StrictMode>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>
      </React.StrictMode>,
    )
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  expect(listProblems).toHaveBeenCalledTimes(1)
  expect(element.textContent).toContain('First problem')
  await act(async () => root.unmount())
  element.remove()
})

it('marks solved LeetCode problems and hides them until requested', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  const solved: Problem = { ...first, platformId: 'solved', title: 'Already solved', accepted: true }
  const todo: Problem = { ...first, platformId: 'todo', title: 'Still to do' }
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [solved, todo], total: 2, pageSize: 50 })
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  expect(element.textContent).toContain('Still to do')
  expect(element.textContent).not.toContain('Already solved')
  const toggle = element.querySelector<HTMLInputElement>('input[type="checkbox"]')!
  await act(async () => { toggle.click() })
  expect(element.textContent).toContain('Already solved')
  expect(element.textContent).toContain('已 AC')
  await act(async () => root.unmount())
  element.remove()
})

it('shows a single request error with retry instead of a misleading empty state', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  vi.spyOn(leetcodeService, 'listProblems').mockRejectedValue({
    response: { data: { message: 'LeetCode 列表请求失败（502）' } },
  })
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1)
  expect(element.querySelector('[role="alert"]')?.textContent).toContain('LeetCode 列表请求失败（502）')
  expect(element.textContent).not.toContain('暂时没有题目可显示')
  expect(element.querySelector('button[aria-label="重新加载题目列表"]')).not.toBeNull()
  await act(async () => root.unmount())
  element.remove()
})

it('refreshes a restored cached problem without resetting the active work state', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const cached: Problem = { ...first, contentHtml: '<p>Cached statement</p>' }
  const fresh: Problem = { ...first, title: 'Fresh problem', contentHtml: '<p>Fresh statement</p>' }
  useAppStore.setState({
    ...useAppStore.getInitialState(),
    activeProblem: cached,
    mode: 'FOCUS',
    focusStartTs: 123,
    focusElapsedSec: 45,
    code: 'draft in progress',
  }, true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  let resolveDetail!: (problem: Problem) => void
  const getProblem = vi.spyOn(leetcodeService, 'getProblem')
    .mockReturnValue(new Promise(resolve => { resolveDetail = resolve }))
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
  })
  expect(element.textContent).toContain('Cached statement')
  expect(getProblem).toHaveBeenCalledWith('one')

  await act(async () => resolveDetail(fresh))
  expect(element.textContent).toContain('Fresh statement')
  expect(useAppStore.getState()).toMatchObject({
    mode: 'FOCUS', focusStartTs: 123, focusElapsedSec: 45, code: 'draft in progress',
  })

  await act(async () => root.unmount())
  element.remove()
})

it('keeps the cached statement available when refreshing a restored problem fails', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const cached: Problem = { ...first, contentHtml: '<p>Cached statement remains</p>' }
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: cached, mode: 'PREP' }, true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  vi.spyOn(leetcodeService, 'getProblem').mockImplementation(async () => { throw new Error('offline') })
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  expect(element.textContent).toContain('Cached statement remains')
  expect(element.textContent).toContain('继续显示已缓存内容')
  expect(useAppStore.getState().activeProblem).toEqual(cached)
  await act(async () => root.unmount())
  element.remove()
})

it('does not apply a restored detail response after another problem is selected', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const cached: Problem = { ...first, contentHtml: '<p>Old cached statement</p>' }
  const next: Problem = { ...first, platformId: 'two', title: 'Selected problem', contentHtml: '<p>Selected statement</p>' }
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: cached, mode: 'PREP' }, true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  let resolveDetail!: (problem: Problem) => void
  vi.spyOn(leetcodeService, 'getProblem').mockReturnValue(new Promise(resolve => { resolveDetail = resolve }))
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
  })
  await act(async () => useAppStore.getState().setActiveProblem(next))
  await act(async () => resolveDetail({ ...cached, title: 'Late old response' }))

  expect(useAppStore.getState().activeProblem).toEqual(next)
  expect(element.textContent).toContain('Selected statement')
  expect(element.textContent).not.toContain('Late old response')
  await act(async () => root.unmount())
  element.remove()
})

it('lets the user retry a failed background refresh without leaving the cached problem', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const cached: Problem = { ...first, contentHtml: '<p>Cached statement</p>' }
  const fresh: Problem = { ...first, title: 'Updated problem', contentHtml: '<p>Updated statement</p>' }
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: cached, mode: 'PREP' }, true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  const getProblem = vi.spyOn(leetcodeService, 'getProblem')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(fresh)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(element.textContent).toContain('继续显示已缓存内容')

  await act(async () => element.querySelector<HTMLButtonElement>('button[aria-label="重试更新题面"]')!.click())

  expect(getProblem).toHaveBeenCalledTimes(2)
  expect(element.textContent).toContain('Updated statement')
  expect(useAppStore.getState().activeProblem?.title).toBe('Updated problem')
  await act(async () => root.unmount())
  element.remove()
})

it('prefills a deep-solve prompt without sending it', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  sessionStorage.clear()
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: first, mode: 'REVIEW' }, true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [], total: 0, pageSize: 50 })
  vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(first)
  const chatStream = vi.spyOn(agentService, 'chatStream')
  let opened = 0
  const onOpen = () => { opened += 1 }
  window.addEventListener(OPEN_COACH_EVENT, onOpen)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(element.querySelector('button[aria-label="让教练拆解当前题目"]')).toBeNull()

  await act(async () => { useAppStore.setState({ mode: 'PREP' }) })
  const button = element.querySelector<HTMLButtonElement>('button[aria-label="让教练拆解当前题目"]')
  expect(button).not.toBeNull()
  await act(async () => button!.click())

  expect(useAppStore.getState().chatDrafts['LEETCODE:one']).toContain('请深入拆解《First problem》')
  expect(Object.values(useAppStore.getState().chatDrafts).some(draft => draft.includes('反例'))).toBe(true)
  expect(takeTurnCapability('PREP')).toBe('deep_solve')
  expect(opened).toBe(1)
  expect(chatStream).not.toHaveBeenCalled()

  act(() => useAppStore.getState().setChatDraft('我的草稿'))
  await act(async () => button!.click())
  expect(useAppStore.getState().chatDrafts['LEETCODE:one']).toBe('我的草稿')
  expect(takeTurnCapability('PREP')).toBe('deep_solve')

  window.removeEventListener(OPEN_COACH_EVENT, onOpen)
  await act(async () => root.unmount())
  element.remove()
})

it('restores the remembered platform, difficulty, topic, and AC filter', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  saveProblemPickerPrefs({ platform: 'LEETCODE', difficulty: 'MEDIUM', topic: 'array-hash', showAccepted: true, page: 2 })
  const listProblems = vi.spyOn(leetcodeService, 'listProblems')
    .mockResolvedValue({ problems: [first], total: 120, pageSize: 50 })
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  expect(element.querySelector<HTMLSelectElement>('select[aria-label="按难度筛选"]')!.value).toBe('MEDIUM')
  expect(element.querySelector<HTMLSelectElement>('select[aria-label="按专项训练筛选"]')!.value).toBe('array-hash')
  expect(element.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true)
  expect(listProblems).toHaveBeenCalledWith({ page: 2, difficulty: 'MEDIUM', topicSlugs: ['array', 'hash-table'] })
  expect(element.textContent).toContain('2 / 3')
  await act(async () => root.unmount())
  element.remove()
})

it('saves picker filters for the next picker visit', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [first], total: 120, pageSize: 50 })
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)

  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  const difficulty = element.querySelector<HTMLSelectElement>('select[aria-label="按难度筛选"]')!
  const topic = element.querySelector<HTMLSelectElement>('select[aria-label="按专项训练筛选"]')!
  await act(async () => {
    difficulty.value = 'HARD'
    difficulty.dispatchEvent(new Event('change', { bubbles: true }))
    topic.value = 'dynamic-programming'
    topic.dispatchEvent(new Event('change', { bubbles: true }))
  })

  expect(readProblemPickerPrefs()).toEqual({
    platform: 'LEETCODE',
    difficulty: 'HARD',
    topic: 'dynamic-programming',
    showAccepted: false,
    page: 1,
  })

  await act(async () => {
    Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent === '下一页')!.click()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(readProblemPickerPrefs().page).toBe(2)
  expect(element.textContent).toContain('2 / 3')
  await act(async () => root.unmount())
  element.remove()
})

it('remembers search keywords and re-applies them from the recent list', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [first], total: 1, pageSize: 50 })
  const mount = async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    return { container, root }
  }

  const firstMount = await mount()
  const input = firstMount.container.querySelector<HTMLInputElement>('input[aria-label="搜索当前页题目"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '  first  ')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  expect(readProblemSearchHistory()).toEqual(['first'])
  expect(firstMount.container.querySelector('[aria-label="最近搜索"]')?.textContent).toContain('first')
  await act(async () => firstMount.root.unmount())
  firstMount.container.remove()

  rememberProblemSearch('search')
  const secondMount = await mount()
  const chips = Array.from(secondMount.container.querySelectorAll<HTMLButtonElement>('[aria-label="最近搜索"] button'))
    .filter(chip => !chip.hasAttribute('aria-label'))
  expect(chips.map(chip => chip.textContent)).toEqual(['search', 'first'])
  await act(async () => { chips.find(chip => chip.textContent === 'first')!.click() })
  expect(secondMount.container.querySelector<HTMLInputElement>('input[aria-label="搜索当前页题目"]')!.value).toBe('first')
  expect(readProblemSearchHistory()).toEqual(['first', 'search'])
  await act(async () => {
    secondMount.container.querySelector<HTMLButtonElement>('button[aria-label="清空搜索记录"]')!.click()
  })
  expect(readProblemSearchHistory()).toEqual([])
  expect(secondMount.container.querySelector('[aria-label="最近搜索"]')).toBeNull()
  await act(async () => secondMount.root.unmount())
  secondMount.container.remove()
})

it('restores the list scroll position for the same filters and resets it when they change', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState(useAppStore.getInitialState(), true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [first], total: 120, pageSize: 50 })
  const mount = async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    return { container, root }
  }

  const firstMount = await mount()
  const list = firstMount.container.querySelector<HTMLDivElement>('div.overflow-y-auto')!
  await act(async () => {
    list.scrollTop = 180
    list.dispatchEvent(new Event('scroll', { bubbles: true }))
  })
  await act(async () => firstMount.root.unmount())
  firstMount.container.remove()
  expect(readProblemListScroll()?.top).toBe(180)

  const secondMount = await mount()
  const restored = secondMount.container.querySelector<HTMLDivElement>('div.overflow-y-auto')!
  expect(restored.scrollTop).toBe(180)

  const input = secondMount.container.querySelector<HTMLInputElement>('input[aria-label="搜索当前页题目"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'first')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(secondMount.container.querySelector<HTMLDivElement>('div.overflow-y-auto')!.scrollTop).toBe(0)
  await act(async () => secondMount.root.unmount())
  secondMount.container.remove()
})

it('restores the statement scroll position per problem and resets it on a switch', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAppStore.setState({ ...useAppStore.getInitialState(), activeProblem: first, mode: 'PREP' }, true)
  vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(first)
  const mount = async () => {
    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ProblemPanel /></MemoryRouter>)
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    return { element, root }
  }

  const firstMount = await mount()
  const statement = firstMount.element.querySelector<HTMLDivElement>('div.overflow-y-auto')!
  await act(async () => {
    statement.scrollTop = 240
    statement.dispatchEvent(new Event('scroll', { bubbles: true }))
  })
  await act(async () => firstMount.root.unmount())
  firstMount.element.remove()
  expect(readProblemListScroll('statement')?.top).toBe(240)

  const secondMount = await mount()
  expect(secondMount.element.querySelector<HTMLDivElement>('div.overflow-y-auto')!.scrollTop).toBe(240)

  const other: Problem = { ...first, platformId: 'two', title: 'Second problem' }
  vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(other)
  await act(async () => {
    useAppStore.getState().setActiveProblem(other)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(secondMount.element.querySelector<HTMLDivElement>('div.overflow-y-auto')!.scrollTop).toBe(0)
  await act(async () => secondMount.root.unmount())
  secondMount.element.remove()
})
