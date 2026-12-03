import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import KnowledgeGraphPage from './KnowledgeGraphPage'
import { agentService } from '@/services/agentService'
import type { AgentProfile } from '@/types'
import { commitTeachingRecord, ensureTeachingReviewCard, recordStepAttempt, type TeachingLessonProgress, type TeachingRecord } from '@/services/teachingSession'

vi.mock('@/services/agentService', () => ({
  agentService: {
    getProfile: vi.fn(),
    getMasteryPath: vi.fn(),
  },
}))

const EMPTY_PROFILE = {
  topics: [], edges: [], recentProblems: [], stats: { totalAttempts: 0, accepted: 0, averageDurationSec: 0, streakDays: 0 },
  weakSubtopics: [], bundleVersion: 1,
} as unknown as AgentProfile

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  document.body.innerHTML = ''
})

function seed(evidence: boolean, due: boolean) {
  const past = new Date(Date.now() - 3 * 86400000)
  const lesson: TeachingLessonProgress = {
    contentVersion: 2, stepId: 'recap', status: 'completed', updatedAt: past.toISOString(), draft: {}, attemptsByStep: {},
  }
  commitTeachingRecord(record => {
    let next: TeachingRecord = { ...record, lessons: { ...record.lessons, 'bfs-foundations': lesson } }
    if (evidence) {
      const recorded = recordStepAttempt(lesson, {
        lessonId: 'bfs-foundations', stepId: 'weighted-boundary', kind: 'boundary',
        outcome: 'matched', assistance: 'none', answer: 'x', at: past.toISOString(),
      })
      next = { ...next, lessons: { ...next.lessons, 'bfs-foundations': recorded.lesson } }
    }
    if (due) {
      next = ensureTeachingReviewCard(next, {
        lessonId: 'bfs-foundations', relationId: 'bfs-equal-cost-shortest-path', variantId: 'weighted-sxt', now: past,
      })
    }
    return next
  })
}

async function render() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(agentService.getProfile).mockResolvedValue(EMPTY_PROFILE)
  vi.mocked(agentService.getMasteryPath).mockRejectedValue(new Error('offline'))
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  await act(async () => {
    root.render(<MemoryRouter><KnowledgeGraphPage /></MemoryRouter>)
    await Promise.resolve()
    await Promise.resolve()
  })
  return { element, root }
}

it('shows relation cards derived from course evidence, not Agent mastery', async () => {
  seed(true, false)
  const { element, root } = await render()
  expect(element.textContent).toContain('我的学习关系')
  expect(element.textContent).toContain('BFS 只在等正代价时等于最短路')
  expect(element.textContent).toContain('有独立证据')
  expect(element.textContent).toContain('weighted-boundary 第 1 次')
  act(() => root.unmount())
})

it('routes a due relation card to the unified review path and shows missing evidence honestly', async () => {
  seed(true, true)
  const { element, root } = await render()
  expect(element.textContent).toContain('待复习')
  expect(Array.from(element.querySelectorAll('button')).some(button => button.textContent === '开始到期回想')).toBe(true)
  expect(element.textContent).toContain('暂无可用记录')
  act(() => root.unmount())
})
