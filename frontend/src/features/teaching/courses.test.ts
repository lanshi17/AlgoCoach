import { describe, expect, it } from 'vitest'
import { findTeachingLesson, nextLessonFor, normalizeLessonProgress, resumeStepFor, stepIndex } from './courses'
import type { TeachingLessonProgress, TeachingRecord } from '@/services/teachingSession'

describe('course resume mapping', () => {
  it('maps the published single-step intro without marking the course complete', () => {
    expect(resumeStepFor('bfs-foundations', 1, 'intro', 'completed')).toBe('maze-trace')
    expect(resumeStepFor('bfs-foundations', 1, 'intro', 'in_progress')).toBe('maze-predict')
  })

  it('returns to the first valid step for an unmapped course version', () => {
    expect(resumeStepFor('bfs-foundations', 5, 'weighted-boundary', 'in_progress')).toBe('maze-predict')
    expect(stepIndex(findTeachingLesson('bfs-foundations')!, 'maze-predict')).toBe(0)
  })

  it('keeps a valid current step and falls back from a removed one', () => {
    expect(resumeStepFor('bfs-foundations', 2, 'word-transfer', 'in_progress')).toBe('word-transfer')
    expect(resumeStepFor('bfs-foundations', 2, 'removed-step', 'in_progress')).toBe('maze-predict')
    expect(resumeStepFor('unknown-course', 1, 'x', 'in_progress')).toBe('x')
  })
})

describe('normalized lesson progress', () => {
  const v1Intro: TeachingLessonProgress = {
    contentVersion: 1,
    stepId: 'intro',
    status: 'completed',
    updatedAt: '2026-01-01T00:00:00.000Z',
    draft: {},
    attemptsByStep: {},
  }

  it('treats a completed P1 intro as current-version work that resumes at the trace step', () => {
    expect(normalizeLessonProgress('bfs-foundations', v1Intro)).toMatchObject({
      stepId: 'maze-trace', completed: false, migrated: true,
    })
  })

  it('reports completion only for the current content version', () => {
    expect(normalizeLessonProgress('bfs-foundations', { ...v1Intro, contentVersion: 2, stepId: 'recap' }))
      .toMatchObject({ stepId: 'recap', completed: true, migrated: false })
    expect(normalizeLessonProgress('unknown-course', v1Intro)).toBeNull()
  })
})


it('names the next course from the learning record without adding a top-level route', () => {
  expect(nextLessonFor(null)?.id).toBe('bfs-foundations')
  const record = {
    version: 1, revision: 1,
    lessons: {
      'bfs-foundations': {
        contentVersion: 2, stepId: 'recap', status: 'completed', updatedAt: '2026-01-01T00:00:00.000Z', draft: {}, attemptsByStep: {},
      },
    },
    reviewCards: {},
  } as unknown as TeachingRecord
  expect(nextLessonFor(record)?.id).toBe('round-robin')

  const p1Record = {
    ...record,
    lessons: {
      'bfs-foundations': {
        contentVersion: 1, stepId: 'intro', status: 'completed', updatedAt: '2026-01-01T00:00:00.000Z', draft: {}, attemptsByStep: {},
      },
    },
  } as unknown as TeachingRecord
  expect(nextLessonFor(p1Record)?.id).toBe('bfs-foundations')

  const unknownRecord = {
    ...record,
    lessons: {
      'removed-course': { contentVersion: 1, stepId: 'x', status: 'completed', updatedAt: '2026-01-01T00:00:00.000Z', draft: {}, attemptsByStep: {} },
    },
  } as unknown as TeachingRecord
  expect(nextLessonFor(unknownRecord)?.id).toBe('bfs-foundations')
})
