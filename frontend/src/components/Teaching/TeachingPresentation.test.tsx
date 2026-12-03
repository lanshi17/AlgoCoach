import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { findTeachingLesson } from '@/features/teaching/courses'
import type { TeachingStepAttempts } from '@/services/teachingSession'
import AttemptHistory from './AttemptHistory'
import EvidencePanel from './EvidencePanel'
import LearningProgressSummary from './LearningProgressSummary'
import LessonProgressRail from './LessonProgressRail'
import QuickEntryGrid from './QuickEntryGrid'
import ReviewDueCard from './ReviewDueCard'

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

function render(node: ReactNode) {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  act(() => root.render(node))
  return { element, root }
}

const ATTEMPTS: TeachingStepAttempts = {
  attemptNo: 2,
  first: {
    id: 'a1', lessonId: 'bfs-foundations', stepId: 'weighted-boundary', contentVersion: 2,
    attemptNo: 1, kind: 'boundary', outcome: 'not_matched', assistance: 'hint',
    answer: { minEdges: 1, minCost: 10 }, at: '2026-01-01T00:00:00.000Z',
  },
  latest: {
    id: 'a2', lessonId: 'bfs-foundations', stepId: 'weighted-boundary', contentVersion: 2,
    attemptNo: 2, kind: 'boundary', outcome: 'matched', assistance: 'none',
    answer: { minEdges: 1, minCost: 2 }, at: '2026-01-01T00:05:00.000Z',
  },
}

it('shows the current step, saved evidence count and the next review card', () => {
  const { element, root } = render(
    <LearningProgressSummary progress={{
      lessonId: 'bfs-foundations',
      lessonTitle: '一层一层地找最近',
      stepTitle: '迁移：单词变换',
      stepIndex: 2,
      stepTotal: 5,
      savedEvidence: 3,
      completedLessons: 1,
      totalLessons: 2,
      nextReview: {
        cardId: 'card', lessonId: 'bfs-foundations', title: 'BFS 只在等正代价时等于最短路',
        due: '2026-01-01T00:00:00.000Z', dueNow: true,
      },
    }} />,
  )
  expect(element.textContent).toContain('第 3 / 5 步')
  expect(element.textContent).toContain('一层一层地找最近 · 迁移：单词变换')
  expect(element.textContent).toContain('3 条')
  expect(element.textContent).toContain('已完成 1 / 2 门内置课程')
  expect(element.textContent).toContain('BFS 只在等正代价时等于最短路')
  expect(element.textContent).toContain('已到期')
  act(() => root.unmount())
})

it('says there is no course step instead of inventing progress', () => {
  const { element, root } = render(
    <LearningProgressSummary progress={{
      lessonId: null, lessonTitle: null, stepTitle: null, stepIndex: 0, stepTotal: 0,
      savedEvidence: 0, completedLessons: 0, totalLessons: 2, nextReview: null,
    }} />,
  )
  expect(element.textContent).toContain('还没有进行中的课程')
  expect(element.textContent).toContain('暂无复习卡')
  act(() => root.unmount())
})

it('keeps answer evidence, help state and course completion as separate facts', () => {
  const { element, root } = render(
    <EvidencePanel attempts={ATTEMPTS} hintLevel={2} completed>
      <AttemptHistory attempts={ATTEMPTS} />
    </EvidencePanel>,
  )
  expect(element.textContent).toContain('已保存作答 · 看过解析')
  expect(element.textContent).toContain('课程已完成')
  expect(element.textContent).toContain('首答：')
  expect(element.textContent).toContain('最后一答：')
  expect(element.textContent).toContain('完成只表示「学完此课」，不是判题通过')
  act(() => root.unmount())

  const empty = render(<EvidencePanel hintLevel={0} completed={false}>never rendered</EvidencePanel>)
  expect(empty.element.textContent).toContain('还没有保存的作答')
  expect(empty.element.textContent).not.toContain('课程已完成')
  expect(empty.element.textContent).not.toContain('never rendered')
  act(() => empty.root.unmount())
})

it('marks due review items and disables the action before they are due', () => {
  const onOpen = vi.fn()
  const { element, root } = render(
    <ReviewDueCard
      onOpen={onOpen}
      items={[
        { id: 'card:a', kindLabel: '课程关系卡', title: '带权图', due: '2026-01-01T00:00:00.000Z', dueNow: true },
        { id: 'todo:b', kindLabel: '练习笔记', title: '下次复习', due: '2026-02-01T00:00:00.000Z', dueNow: false },
      ]}
    />,
  )
  const buttons = Array.from(element.querySelectorAll('button'))
  const dueButton = buttons.find(item => item.closest('li')?.textContent?.includes('带权图'))!
  const futureButton = buttons.find(item => item.closest('li')?.textContent?.includes('下次复习'))!
  expect(dueButton.disabled).toBe(false)
  expect(futureButton.disabled).toBe(true)
  expect(element.textContent).toContain('未到期')
  act(() => dueButton.click())
  expect(onOpen).toHaveBeenCalledWith('card:a')
  act(() => root.unmount())
})

it('marks the current lesson step without turning the rail into navigation', () => {
  const lesson = findTeachingLesson('bfs-foundations')!
  const { element, root } = render(
    <LessonProgressRail lesson={lesson} currentIndex={1} completed={false} />,
  )
  const current = element.querySelector('[aria-current="step"]')
  expect(current?.textContent).toContain('沿队列走一遍')
  expect(element.querySelectorAll('nav button')).toHaveLength(0)
  act(() => root.unmount())
})

it('states why a quick entry is unavailable instead of only dimming it', () => {
  const onOpen = vi.fn()
  const { element, root } = render(
    <QuickEntryGrid entries={[{
      id: 'guided', icon: <span />, title: '引导式学习',
      description: '专注中不打开 AI 引导。', actionLabel: '打开引导', disabled: true, onOpen,
    }]} />,
  )
  expect(element.textContent).toContain('专注中不打开 AI 引导。')
  const button = element.querySelector('button')!
  expect(button.disabled).toBe(true)
  act(() => button.click())
  expect(onOpen).not.toHaveBeenCalled()
  act(() => root.unmount())
})
