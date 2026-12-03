import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { commitTeachingRecord, ensureTeachingReviewCard, readTeachingRecord, teachingReviewCardId } from '@/services/teachingSession'
import TeachingLessonPage from './TeachingLessonPage'
import { findTeachingLesson } from '@/features/teaching/courses'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  vi.unstubAllGlobals()
  sessionStorage.clear()
  document.body.innerHTML = ''
})

function renderLesson(path: string) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  act(() => root.render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/learning/lesson/:lessonId" element={<TeachingLessonPage />} />
        <Route path="/home" element={<div>首页</div>} />
        <Route path="/workspace" element={<div>工作区</div>} />
      </Routes>
    </MemoryRouter>,
  ))
  return { element, root }
}

function button(element: HTMLElement, label: string): HTMLButtonElement {
  const found = Array.from(element.querySelectorAll('button')).find(item => item.textContent?.includes(label))
  if (!found) throw new Error(`missing button ${label}`)
  return found
}

function advanceLesson(element: HTMLElement) {
  const footer = Array.from(element.querySelectorAll('button')).find(item =>
    item.textContent === '下一步' && !item.closest('[aria-label$="步进"]'))
  if (!footer) throw new Error('missing lesson progression button')
  act(() => footer.click())
}

function cell(element: HTMLElement, label: string): SVGGElement {
  const found = Array.from(element.querySelectorAll<SVGGElement>('g[role="button"]'))
    .find(item => item.getAttribute('aria-label')?.includes(label))
  if (!found) throw new Error(`missing cell ${label}`)
  return found
}

function setInput(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')!.set!
  setter.call(input, value)
  act(() => input.dispatchEvent(new Event('input', { bubbles: true })))
}

function setSelect(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
  setter.call(select, value)
  act(() => select.dispatchEvent(new Event('change', { bubbles: true })))
}

function seedStep(stepId: string, lessonId = 'bfs-foundations', status: 'in_progress' | 'completed' = 'in_progress') {
  const contentVersion = findTeachingLesson(lessonId)!.contentVersion
  const created = commitTeachingRecord(record => ({
    ...record,
    lessons: {
      ...record.lessons,
      [lessonId]: {
        contentVersion,
        stepId,
        status,
        updatedAt: new Date().toISOString(),
        draft: {},
        attemptsByStep: {},
      },
    },
  }))
  expect(created.ok).toBe(true)
}

it('shows no answer before submission and reveals the same run afterwards', () => {
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  expect(element.textContent).not.toContain('队列先处理浅层')
  expect(element.textContent).not.toContain('距离恰好为 2')

  act(() => cell(element, '第 1 行第 2 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  act(() => button(element, '提交预测').click())
  expect(element.textContent).toContain('再看一层')
  expect(element.textContent).toContain('距离恰好为 2')

  act(() => cell(element, '第 1 行第 2 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  act(() => cell(element, '第 1 行第 3 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  act(() => cell(element, '第 3 行第 1 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  act(() => button(element, '提交预测').click())
  expect(element.textContent).toContain('正确。距离恰好为 2 的格子是 (1,3)、(3,1)')
  expect(element.textContent).toContain('首答：')
  expect(element.textContent).toContain('最后一答：')

  const read = readTeachingRecord()
  expect(read.status).toBe('ready')
  if (read.status !== 'ready') return
  const attempts = read.record.lessons['bfs-foundations'].attemptsByStep['maze-predict']
  expect(attempts.first.outcome).toBe('not_matched')
  expect(attempts.latest?.outcome).toBe('matched')
  expect(attempts.attemptNo).toBe(2)

  act(() => button(element, '下一步').click())
  expect(element.textContent).toContain('沿队列走一遍')
  act(() => root.unmount())
})

it('keeps the first route while accepting both shortest and longer legal routes', () => {
  seedStep('word-transfer')
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  const changes = element.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')[0]
  const route = element.querySelector<HTMLInputElement>('input[placeholder="起点 → 中间词 → 终点"]')!
  expect(route.value).toBe('')
  expect(element.innerHTML).not.toMatch(/hit\s*→\s*hot\s*→\s*(dot|lot)\s*→/)

  setInput(changes, '2')
  setInput(route, 'hit dot cog')
  act(() => button(element, '提交路线').click())
  expect(element.textContent).toContain('这条路不合法')

  setInput(changes, '5')
  setInput(route, 'hit hot dot lot log cog')
  act(() => button(element, '提交路线').click())
  expect(element.textContent).toContain('合法，但不是最短')

  setInput(changes, '4')
  setInput(route, 'hit hot lot log cog')
  act(() => button(element, '提交路线').click())
  expect(element.textContent).toContain('正确：最短 4 次')

  const read = readTeachingRecord()
  if (read.status !== 'ready') throw new Error('missing record')
  const attempts = read.record.lessons['bfs-foundations'].attemptsByStep['word-transfer']
  expect(attempts.first.outcome).toBe('not_matched')
  expect(attempts.first.answer).toMatchObject({ changes: 2, route: ['hit', 'dot', 'cog'] })
  expect(attempts.latest?.answer).toMatchObject({ changes: 4, route: ['hit', 'hot', 'lot', 'log', 'cog'] })
  act(() => root.unmount())
})

it('separates minimum edges from minimum cost in the weighted counterexample', () => {
  seedStep('weighted-boundary')
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  const numbers = element.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')
  setInput(numbers[0], '1')
  setInput(numbers[1], '10')
  setSelect(element.querySelector<HTMLSelectElement>('select')!, 'positive')
  act(() => button(element, '提交判断').click())
  expect(element.textContent).toContain('代价要相加')

  setInput(numbers[1], '2')
  act(() => button(element, '提交判断').click())
  expect(element.textContent).toContain('正确：最少边数是 1，最低总代价是 2')

  const read = readTeachingRecord()
  if (read.status !== 'ready') throw new Error('missing record')
  const attempts = read.record.lessons['bfs-foundations'].attemptsByStep['weighted-boundary']
  expect(attempts.first.answer).toMatchObject({ minEdges: 1, minCost: 10 })
  expect(attempts.latest?.outcome).toBe('matched')
  act(() => root.unmount())
})

it('answers a due review first and only advances the card after self-rating', () => {
  const past = new Date(Date.now() - 2 * 86400000)
  const created = commitTeachingRecord(record => ensureTeachingReviewCard(record, {
    lessonId: 'bfs-foundations',
    relationId: 'bfs-equal-cost-shortest-path',
    variantId: 'weighted-sxt',
    now: past,
  }))
  expect(created.ok).toBe(true)
  const cardId = teachingReviewCardId('bfs-foundations', 'bfs-equal-cost-shortest-path', 'weighted-sxt')
  const { element, root } = renderLesson(`/learning/lesson/bfs-foundations?review=${encodeURIComponent(cardId)}`)
  expect(element.textContent).toContain('到期回想')
  expect(element.textContent).not.toContain('正确：最少 1 条边')

  const numbers = element.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')
  setInput(numbers[0], '1')
  setInput(numbers[1], '2')
  setSelect(element.querySelector<HTMLSelectElement>('select')!, 'positive')
  act(() => button(element, '提交答案').click())
  expect(element.textContent).toContain('正确：最少 1 条边，最低总代价 2')

  const before = readTeachingRecord()
  if (before.status !== 'ready') throw new Error('missing record')
  expect(before.record.reviewCards[cardId].card.reviewCount).toBe(0)
  act(() => button(element, '想起来了').click())
  expect(element.textContent).toContain('这一轮已经评分')
  const after = readTeachingRecord()
  if (after.status !== 'ready') throw new Error('missing record')
  expect(after.record.reviewCards[cardId].card.reviewCount).toBe(1)
  act(() => root.unmount())
})

it('preserves the first saved review answer when a stale second page submits, and restores it on reopen', () => {
  const past = new Date(Date.now() - 2 * 86400000)
  expect(commitTeachingRecord(record => ensureTeachingReviewCard(record, {
    lessonId: 'bfs-foundations', relationId: 'bfs-equal-cost-shortest-path', variantId: 'weighted-sxt', now: past,
  })).ok).toBe(true)
  const cardId = teachingReviewCardId('bfs-foundations', 'bfs-equal-cost-shortest-path', 'weighted-sxt')
  const path = `/learning/lesson/bfs-foundations?review=${encodeURIComponent(cardId)}`
  const first = renderLesson(path)
  const stale = renderLesson(path)
  for (const [page, cost] of [[first, '2'], [stale, '5']] as const) {
    const fields = page.element.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')
    setInput(fields[0], '1')
    setInput(fields[1], cost)
    setSelect(page.element.querySelector<HTMLSelectElement>('select')!, 'positive')
  }
  act(() => button(first.element, '提交答案').click())
  act(() => button(stale.element, '提交答案').click())
  expect(stale.element.querySelector('[role="alert"]')).not.toBeNull()
  expect(stale.element.textContent).not.toContain('刚才回想得怎么样')
  act(() => { first.root.unmount(); stale.root.unmount() })

  const refreshed = renderLesson(path)
  expect(refreshed.element.textContent).toContain('正确：最少 1 条边，最低总代价 2')
  act(() => button(refreshed.element, '想起来了').click())
  const saved = readTeachingRecord()
  if (saved.status !== 'ready') throw new Error('missing review')
  expect(saved.record.reviewCards[cardId].card.reviewCount).toBe(1)
  act(() => refreshed.root.unmount())
})

it('explains an unknown course and leaves the record untouched', () => {
  const { element, root } = renderLesson('/learning/lesson/unknown-course')
  expect(element.textContent).toContain('没有找到这门课')
  expect(readTeachingRecord()).toEqual({ status: 'empty' })
  act(() => root.unmount())
})

it('allows a temporary trial without overwriting an unreadable record', () => {
  localStorage.setItem('algocoach.teaching', '{broken')
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  expect(element.textContent).toContain('本机教学进度无法读取')
  act(() => cell(element, '第 1 行第 3 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  act(() => button(element, '提交预测').click())
  advanceLesson(element)
  act(() => button(element, '记录这次观察').click())
  advanceLesson(element)
  act(() => button(element, '填入合法偏长示例').click())
  act(() => button(element, '提交路线').click())
  advanceLesson(element)
  const numbers = element.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')
  setInput(numbers[0], '1')
  setInput(numbers[1], '2')
  setSelect(element.querySelector<HTMLSelectElement>('select')!, 'positive')
  act(() => button(element, '提交判断').click())
  advanceLesson(element)
  act(() => button(element, '完成此课').click())
  expect(element.textContent).toContain('进度和复习卡都不会保存')
  expect(element.textContent).not.toContain('复习卡会在到期后')
  expect(localStorage.getItem('algocoach.teaching')).toBe('{broken')
  act(() => root.unmount())
})


it('clears an old observation when the maze changes but keeps the recorded attempt', () => {
  seedStep('maze-trace')
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  const player = element.querySelector<HTMLElement>('[aria-label="迷宫遍历步进"]')!
  act(() => button(player, '下一步').click())
  act(() => button(element, '记录这次观察').click())
  expect(element.textContent).toContain('出口最短距离是 4')
  act(() => cell(element, '第 1 行第 2 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  act(() => cell(element, '第 2 行第 1 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(element.textContent).toContain('出口距离不可达')
  expect(element.textContent).not.toContain('出口最短距离是 4')
  expect(element.textContent).toContain('首答：')
  expect(element.textContent).toContain('exitDistance=4')
  expect(player.textContent).toContain('第 1 / 2 步')
  act(() => button(element, '重置迷宫').click())
  expect(element.textContent).toContain('出口距离4')
  act(() => root.unmount())
})

it('runs both round-robin timelines from one batch and rejects invalid input in place', () => {
  seedStep('rr-experiment', 'round-robin')
  const { element, root } = renderLesson('/learning/lesson/round-robin')
  expect(element.textContent).toContain('运行两种时间片')
  act(() => button(element, '运行两种时间片').click())
  expect(element.textContent).toContain('时间片 2')
  expect(element.textContent).toContain('时间片 4')
  expect(element.textContent).toContain('切换次数（不计切换成本）：时间片 2 → 5；时间片 4 → 3')
  expect(element.textContent).toContain('首次响应时间 = 第一次运行时刻 − 到达时刻')
  expect(element.textContent).not.toContain('AC')
  expect(element.textContent).not.toContain('WA')
  const player = element.querySelector('[aria-label="时间片 2步进"]') as HTMLElement
  const next = button(player, '下一步')
  expect(element.textContent).toContain('当前片段：A[0,2)；就绪队列：空')
  act(() => next.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(player.textContent).toContain('第 2 / 6 步')
  expect(element.textContent).toContain('当前片段：B[2,4)；就绪队列：C → A')

  const processes = element.querySelector<HTMLTextAreaElement>('textarea')!
  setInput(processes, 'A 0 5\nA 1 3')
  act(() => button(element, '运行两种时间片').click())
  expect(element.textContent).toContain('进程 ID 重复')
  expect(element.textContent).not.toContain('切换次数（不计切换成本）')

  setInput(processes, 'A 0 5\nB 1 3\nC 2 1')
  act(() => button(element, '运行两种时间片').click())
  act(() => button(element, '记录这次观察').click())
  const read = readTeachingRecord()
  if (read.status !== 'ready') throw new Error('missing record')
  expect(read.record.lessons['round-robin'].attemptsByStep['rr-experiment'].first).toMatchObject({
    outcome: 'observed',
    answer: { quantumA: 2, switchesA: 5, quantumB: 4, switchesB: 3 },
  })
  advanceLesson(element)
  act(() => button(element, '完成此课').click())
  expect(element.textContent).toContain('已学完此课')
  expect(element.textContent).toContain('首次响应是第一次运行时刻减去到达时刻')
  expect(element.textContent).not.toContain('提交预测')
  act(() => root.unmount())

  const resumed = renderLesson('/learning/lesson/round-robin')
  expect(resumed.element.textContent).toContain('首次响应是第一次运行时刻减去到达时刻')
  expect(resumed.element.textContent).not.toContain('提交预测')
  const completed = readTeachingRecord()
  if (completed.status !== 'ready') throw new Error('missing completion')
  expect(completed.record.lessons['round-robin']).toMatchObject({ status: 'completed', stepId: 'rr-recap' })
  act(() => resumed.root.unmount())
})

it('restores an older round-robin completion to the recap rather than reopening the prediction', () => {
  seedStep('recap', 'round-robin', 'completed')
  const { element, root } = renderLesson('/learning/lesson/round-robin')
  expect(element.textContent).toContain('已学完此课')
  expect(element.textContent).toContain('首次响应是第一次运行时刻减去到达时刻')
  expect(element.textContent).not.toContain('提交预测')
  act(() => root.unmount())
})

it('keeps both round-robin timelines stepable with reduced motion', () => {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
  seedStep('rr-experiment', 'round-robin')
  const { element, root } = renderLesson('/learning/lesson/round-robin')
  act(() => button(element, '运行两种时间片').click())
  for (const quantum of [2, 4]) {
    const player = element.querySelector<HTMLElement>(`[aria-label="时间片 ${quantum}步进"]`)!
    expect(Array.from(player.querySelectorAll('button'), item => item.textContent)).not.toContain('播放')
    act(() => button(player, '下一步').click())
    expect(player.textContent).toContain('第 2 /')
  }
  expect(element.textContent).toContain('当前片段：B[2,4)；就绪队列：C → A')
  expect(element.textContent).toContain('当前片段：B[4,7)；就绪队列：C → A')
  act(() => root.unmount())
})

it('persists revealed guidance before accepting a first answer after reload', () => {
  seedStep('weighted-boundary')
  const initial = renderLesson('/learning/lesson/bfs-foundations')
  act(() => button(initial.element, '提示 1').click())
  act(() => button(initial.element, '提示 2').click())
  act(() => initial.root.unmount())

  const resumed = renderLesson('/learning/lesson/bfs-foundations')
  expect(resumed.element.textContent).toContain('已看过部分答案')
  const numbers = resumed.element.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')
  setInput(numbers[0], '1')
  setInput(numbers[1], '2')
  setSelect(resumed.element.querySelector<HTMLSelectElement>('select')!, 'positive')
  act(() => button(resumed.element, '提交判断').click())
  const read = readTeachingRecord()
  if (read.status !== 'ready') throw new Error('missing answer')
  expect(read.record.lessons['bfs-foundations'].attemptsByStep['weighted-boundary'].first)
    .toMatchObject({ outcome: 'matched', assistance: 'revealed' })
  act(() => resumed.root.unmount())
})

it('refuses to submit into a different workspace even if both records have the same revision', () => {
  seedStep('maze-predict')
  const original = localStorage.getItem('algocoach.teaching')
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  localStorage.setItem('algocoach.workspaceId', 'other')
  seedStep('maze-trace')
  const other = localStorage.getItem('algocoach.teaching.other')

  act(() => button(element, '提交预测').click())

  expect(element.querySelector('[role="alert"]')?.textContent).toContain('已切换工作区')
  expect(element.textContent).not.toContain('首答：')
  expect(localStorage.getItem('algocoach.teaching')).toBe(original)
  expect(localStorage.getItem('algocoach.teaching.other')).toBe(other)
  act(() => root.unmount())
})

it('marks the invalid fields and keeps every entered value after a wrong answer', () => {
  seedStep('weighted-boundary')
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  const numbers = element.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')
  const select = element.querySelector<HTMLSelectElement>('select')!
  setInput(numbers[0], '1')
  setInput(numbers[1], '10')
  setSelect(select, 'positive')
  act(() => button(element, '提交判断').click())

  expect(numbers[0].getAttribute('aria-invalid')).toBe('true')
  expect(numbers[1].getAttribute('aria-invalid')).toBe('true')
  const describedBy = numbers[0].getAttribute('aria-describedby')
  expect(describedBy).toBe('weighted-boundary-feedback')
  expect(document.getElementById(describedBy!)?.textContent).toContain('代价要相加')
  expect(numbers[1].value).toBe('10')
  expect(select.value).toBe('positive')
  act(() => root.unmount())
})

