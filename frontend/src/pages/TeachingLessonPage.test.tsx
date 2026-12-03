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

function seedStep(stepId: string, lessonId = 'bfs-foundations') {
  const contentVersion = findTeachingLesson(lessonId)!.contentVersion
  const created = commitTeachingRecord(record => ({
    ...record,
    lessons: {
      ...record.lessons,
      [lessonId]: {
        contentVersion,
        stepId,
        status: 'in_progress',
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
  const route = element.querySelector<HTMLInputElement>('input[placeholder="hit → hot → dot → dog → cog"]')!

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
  expect(localStorage.getItem('algocoach.teaching')).toBe('{broken')
  act(() => cell(element, '第 1 行第 3 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  act(() => button(element, '提交预测').click())
  expect(localStorage.getItem('algocoach.teaching')).toBe('{broken')
  act(() => root.unmount())
})


it('pauses and resets the maze input without clearing submitted evidence', () => {
  seedStep('maze-trace')
  const { element, root } = renderLesson('/learning/lesson/bfs-foundations')
  const cellLabel = () => element.querySelector('[aria-label*="第 1 行第 2 列"]')?.getAttribute('aria-label')
  expect(cellLabel()).toContain('通路')
  act(() => cell(element, '第 1 行第 2 列').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(cellLabel()).toContain('墙')
  act(() => button(element, '重置迷宫').click())
  expect(cellLabel()).toContain('通路')
  expect(button(element, '下一步')).toBeDefined()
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
  act(() => root.unmount())
})
