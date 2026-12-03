import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/stores/useAppStore'
import { commitTeachingRecord } from '@/services/teachingSession'
import { saveGuidedSession } from '@/services/guidedSession'
import LearningHomePage from './LearningHomePage'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
  document.body.innerHTML = ''
})

function resetStore() {
  useAppStore.setState({
    ...useAppStore.getInitialState(),
    activeProblem: null,
    mode: 'IDLE',
    codeEdited: false,
    lastSubmission: null,
    focusStartTs: null,
    focusElapsedSec: 0,
    problemDrafts: {},
    problemFocusElapsed: {},
  }, true)
}

function LessonLocation() {
  const location = useLocation()
  return <div>课程占位 {location.pathname}{location.search}</div>
}

function renderHome() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  act(() => root.render(
    <MemoryRouter initialEntries={['/home']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/home" element={<LearningHomePage />} />
        <Route path="/learning/lesson/:lessonId" element={<LessonLocation />} />
        <Route path="/learning/guided" element={<div>引导页</div>} />
        <Route path="/workspace" element={<div>工作区</div>} />
        <Route path="/learning/dashboard" element={<div>学习记录</div>} />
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

it('starts a new learner in the three-minute practice without any model call', () => {
  resetStore()
  const { element, root } = renderHome()
  expect(element.textContent).toContain('三分钟入门')
  expect(element.textContent).toContain('预测两步能到哪')
  act(() => button(element, '开始').click())
  expect(element.textContent).toContain('课程占位 /learning/lesson/bfs-foundations')
  act(() => root.unmount())
})

it('shows the active focus and disables problem/AI quick entries', () => {
  resetStore()
  useAppStore.getState().setActiveProblem({
    id: 'focus', platform: 'LEETCODE', platformId: 'focus', title: 'Focus', difficulty: 'EASY',
    contentHtml: '', topics: [], sampleTestCases: '', codeSnippets: [],
  })
  useAppStore.getState().enterFocus()
  const { element, root } = renderHome()
  expect(element.textContent).toContain('回到专注练习')
  expect(button(element, '打开题库').disabled).toBe(true)
  expect(button(element, '打开引导').disabled).toBe(true)
  act(() => button(element, '回到编辑器').click())
  expect(element.textContent).toContain('工作区')
  act(() => root.unmount())
})

it('resumes an in-progress lesson ahead of a guided session', () => {
  resetStore()
  const created = commitTeachingRecord(record => ({
    ...record,
    lessons: {
      ...record.lessons,
      'bfs-foundations': {
        contentVersion: 2,
        stepId: 'maze-trace',
        status: 'in_progress',
        updatedAt: new Date().toISOString(),
        draft: {},
        attemptsByStep: {},
      },
    },
  }))
  expect(created.ok).toBe(true)
  saveGuidedSession({ topic: '二分', stage: 0, messages: [] })
  const { element, root } = renderHome()
  expect(element.textContent).toContain('继续课程')
  expect(element.textContent).toContain('一层一层地找最近')
  expect(button(element, '开始').textContent).toContain('开始')
  act(() => button(element, '开始').click())
  expect(element.textContent).toContain('课程占位 /learning/lesson/bfs-foundations')
  act(() => root.unmount())
})

it('resumes a completed P1 intro instead of skipping to the next course', () => {
  resetStore()
  const created = commitTeachingRecord(record => ({
    ...record,
    lessons: {
      ...record.lessons,
      'bfs-foundations': {
        contentVersion: 1,
        stepId: 'intro',
        status: 'completed',
        updatedAt: new Date().toISOString(),
        draft: {},
        attemptsByStep: {},
      },
    },
  }))
  expect(created.ok).toBe(true)
  const { element, root } = renderHome()
  expect(element.textContent).toContain('继续课程')
  expect(element.textContent).toContain('一层一层地找最近')
  expect(element.textContent).not.toContain('时间片轮转')
  act(() => button(element, '开始').click())
  expect(element.textContent).toContain('课程占位 /learning/lesson/bfs-foundations')
  act(() => root.unmount())
})

it('offers the guided session when it is the strongest valid resume point', () => {
  resetStore()
  saveGuidedSession({ topic: '二分', stage: 1, messages: [] })
  const { element, root } = renderHome()
  expect(element.textContent).toContain('继续引导式学习')
  act(() => button(element, '开始').click())
  expect(element.textContent).toContain('引导页')
  act(() => root.unmount())
})

it('sends a due lesson card to the validated review route with its real reason', () => {
  resetStore()
  const past = new Date(Date.now() - 86400000)
  const created = commitTeachingRecord(record => ({
    ...record,
    lessons: {
      ...record.lessons,
      'bfs-foundations': {
        contentVersion: 2, stepId: 'recap', status: 'completed', updatedAt: past.toISOString(),
        draft: {}, attemptsByStep: {},
      },
    },
    reviewCards: {
      ...record.reviewCards,
      'bfs-foundations::bfs-equal-cost-shortest-path::weighted-sxt': {
        lessonId: 'bfs-foundations',
        relationId: 'bfs-equal-cost-shortest-path',
        variantId: 'weighted-sxt',
        card: {
          intervalDays: 1, ease: 2.5, streak: 0, lapses: 0, reviewCount: 0, reps: 0,
          lastReview: null, due: past.toISOString(), state: 'new',
        },
      },
    },
  }))
  expect(created.ok).toBe(true)
  const { element, root } = renderHome()
  expect(element.textContent).toContain('到期复习')
  expect(element.textContent).toContain('已到期')
  act(() => button(element, '开始').click())
  expect(element.textContent).toContain('/learning/lesson/bfs-foundations?review=bfs-foundations%3A%3Abfs-equal-cost-shortest-path%3A%3Aweighted-sxt')
  act(() => root.unmount())
})

it('keeps the unreadable notice and does not rebuild the record', () => {
  resetStore()
  localStorage.setItem('algocoach.teaching', '{broken')
  const { element, root } = renderHome()
  expect(element.textContent).toContain('本机教学进度无法读取')
  expect(localStorage.getItem('algocoach.teaching')).toBe('{broken')
  act(() => root.unmount())
})
