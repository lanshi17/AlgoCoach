import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import LearningSpacePage from './LearningSpacePage'
import { useAppStore } from '@/stores/useAppStore'
import { agentService } from '@/services/agentService'
import { commitTeachingRecord } from '@/services/teachingSession'

const initialState = useAppStore.getState()

function Destination() {
  const location = useLocation()
  return <div data-testid="destination">{location.pathname}</div>
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  useAppStore.setState(initialState, true)
  vi.spyOn(agentService, 'getProfile').mockRejectedValue(new Error('offline'))
})
afterEach(() => {
  useAppStore.setState(initialState, true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function renderDashboard() {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/learning/dashboard']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/learning/dashboard" element={<LearningSpacePage />} />
          <Route path="/learning/lesson/:lessonId" element={<Destination />} />
          <Route path="/workspace" element={<Destination />} />
          <Route path="/knowledge/library" element={<Destination />} />
          <Route path="/progress" element={<Destination />} />
        </Routes>
      </MemoryRouter>,
    )
    await Promise.resolve()
  })
  const button = Array.from(element.querySelectorAll('button')).find(item => item.textContent?.includes('继续内置课程'))
  expect(button).toBeDefined()
  act(() => button!.click())
  return { element, root }
}

it('enters the next built-in course from learning records without a new top-level nav', async () => {
  const created = commitTeachingRecord(record => ({
    ...record,
    lessons: {
      ...record.lessons,
      'bfs-foundations': {
        contentVersion: 2, stepId: 'recap', status: 'completed',
        updatedAt: '2026-01-01T00:00:00.000Z', draft: {}, attemptsByStep: {},
      },
    },
  }))
  expect(created.ok).toBe(true)
  const { element, root } = await renderDashboard()
  expect(element.querySelector('[data-testid="destination"]')?.textContent).toBe('/learning/lesson/round-robin')
  act(() => root.unmount())
})

it('keeps a completed P1 intro resumable instead of entering the next course', async () => {
  const created = commitTeachingRecord(record => ({
    ...record,
    lessons: {
      ...record.lessons,
      'bfs-foundations': {
        contentVersion: 1, stepId: 'intro', status: 'completed',
        updatedAt: '2026-01-01T00:00:00.000Z', draft: {}, attemptsByStep: {},
      },
    },
  }))
  expect(created.ok).toBe(true)
  const { element, root } = await renderDashboard()
  expect(element.querySelector('[data-testid="destination"]')?.textContent).toBe('/learning/lesson/bfs-foundations')
  act(() => root.unmount())
})
