import { afterEach, describe, expect, it } from 'vitest'
import { deriveRelationEvidence, teachingReviewReason, TEACHING_RELATIONS } from './relations'
import {
  commitTeachingRecord, ensureTeachingReviewCard, recordStepAttempt, type TeachingLessonProgress,
  type TeachingRecord,
} from '@/services/teachingSession'

const NOW = new Date('2026-01-01T00:00:00.000Z')

afterEach(() => { localStorage.clear() })

function baseLesson(): TeachingLessonProgress {
  return { contentVersion: 2, stepId: 'recap', status: 'completed', updatedAt: NOW.toISOString(), draft: {}, attemptsByStep: {} }
}

function attempt(stepId: string, overrides: Partial<Parameters<typeof recordStepAttempt>[1]> = {}) {
  return {
    lessonId: 'bfs-foundations',
    stepId,
    kind: 'boundary' as const,
    outcome: 'matched' as const,
    assistance: 'none' as const,
    answer: 'x',
    at: NOW.toISOString(),
    ...overrides,
  }
}

function recordWith(lesson: TeachingLessonProgress, extra?: (record: TeachingRecord) => TeachingRecord): TeachingRecord {
  const result = commitTeachingRecord(record => {
    const next = { ...record, lessons: { ...record.lessons, 'bfs-foundations': lesson } }
    return extra ? extra(next) : next
  })
  if (!result.ok) throw new Error('seed failed')
  return result.record
}

describe('relation evidence', () => {
  it('claims independent evidence only from current-version, unassisted first answers', () => {
    let lesson = baseLesson()
    lesson = recordStepAttempt(lesson, attempt('weighted-boundary')).lesson
    const record = recordWith(lesson)
    const evidence = deriveRelationEvidence(record, NOW)
    const relation = evidence.find(item => item.relation.id === 'bfs-equal-cost-shortest-path')
    expect(relation?.state).toBe('independent')
    expect(relation?.reason).toContain('不代表整门课已掌握')
  })

  it('marks an assisted answer as assisted and a completed course without evidence as touched', () => {
    let lesson = baseLesson()
    lesson = recordStepAttempt(lesson, attempt('word-transfer', { kind: 'transfer', assistance: 'hint' })).lesson
    const assisted = deriveRelationEvidence(recordWith(lesson), NOW)
      .find(item => item.relation.id === 'state-graph-word-transformation')
    expect(assisted?.state).toBe('assisted')

    const inProgress = recordWith(recordStepAttempt({ ...baseLesson(), status: 'in_progress' }, attempt('word-transfer', { kind: 'transfer', assistance: 'hint' })).lesson)
    const hinted = deriveRelationEvidence(inProgress, NOW)
      .find(item => item.relation.id === 'state-graph-word-transformation')
    expect(hinted?.label).toBe('有提示')
    expect(hinted?.reason).not.toContain('完成')

    const touched = deriveRelationEvidence(recordWith(baseLesson()), NOW)
      .find(item => item.relation.id === 'state-graph-word-transformation')
    expect(touched?.state).toBe('touched')
  })

  it('keeps a completed P1 intro as touched work without claiming the current course is complete', () => {
    const intro: TeachingLessonProgress = { ...baseLesson(), contentVersion: 1, stepId: 'intro', status: 'completed' }
    const lesson = recordStepAttempt(intro, attempt('intro', { kind: 'prediction' })).lesson
    const evidence = deriveRelationEvidence(recordWith(lesson), NOW)
      .find(item => item.relation.id === 'bfs-equal-cost-shortest-path')
    expect(evidence).toMatchObject({ state: 'touched', label: '已接触' })
    expect(evidence?.reason).toContain('旧版')
    expect(evidence?.reason).not.toContain('课程已完成')
  })

  it('does not treat an older course version as proof of the current relation', () => {
    let lesson = baseLesson()
    lesson = recordStepAttempt(lesson, attempt('weighted-boundary')).lesson
    // Rewrite the evidence to the old version; the current course is v2.
    const old = {
      ...lesson,
      attemptsByStep: {
        'weighted-boundary': {
          ...lesson.attemptsByStep['weighted-boundary'],
          first: { ...lesson.attemptsByStep['weighted-boundary'].first, contentVersion: 1 },
        },
      },
    }
    const evidence = deriveRelationEvidence(recordWith(old), NOW)
      .find(item => item.relation.id === 'bfs-equal-cost-shortest-path')
    expect(evidence?.state).toBe('touched')
  })

  it('shows a due review and a real recommendation reason instead of guessing a weakness', () => {
    let lesson = baseLesson()
    lesson = recordStepAttempt(lesson, attempt('weighted-boundary', {
      outcome: 'not_matched',
      answer: { minEdges: 1, minCost: 1, equivalence: 'any' },
    })).lesson
    const record = recordWith(lesson, next => ensureTeachingReviewCard(next, {
      lessonId: 'bfs-foundations',
      relationId: 'bfs-equal-cost-shortest-path',
      variantId: 'weighted-sxt',
      now: new Date(NOW.getTime() - 2 * 86400000),
    }))
    const evidence = deriveRelationEvidence(record, NOW).find(item => item.relation.id === 'bfs-equal-cost-shortest-path')
    expect(evidence?.state).toBe('due')
    expect(teachingReviewReason(record, 'bfs-foundations')).toBe('上次作答把最低代价和最少步数填成了同一个数')
    expect(teachingReviewReason(null, 'bfs-foundations')).toBe('已到期')
  })

  it('falls back to the real due reason unless the structured answer shows the edge/cost confusion', () => {
    const lesson = recordStepAttempt(baseLesson(), attempt('weighted-boundary', {
      outcome: 'not_matched',
      answer: { minEdges: 1, minCost: 2, equivalence: 'any' },
    })).lesson
    expect(teachingReviewReason(recordWith(lesson), 'bfs-foundations')).toBe('已到期')

    const unstructured = recordStepAttempt(baseLesson(), attempt('weighted-boundary', { outcome: 'not_matched' })).lesson
    expect(teachingReviewReason(recordWith(unstructured), 'bfs-foundations')).toBe('已到期')

    const confused = recordStepAttempt(baseLesson(), attempt('weighted-boundary', {
      outcome: 'not_matched', answer: { minEdges: 1, minCost: 1, equivalence: 'any' },
    })).lesson
    const corrected = recordStepAttempt(confused, attempt('weighted-boundary', {
      answer: { minEdges: 1, minCost: 2, equivalence: 'positive' },
    })).lesson
    expect(teachingReviewReason(recordWith(corrected), 'bfs-foundations')).toBe('已到期')
  })

  it('exposes every relation with an implementation, condition or transfer type', () => {
    expect(TEACHING_RELATIONS.map(relation => relation.type)).toEqual(['implementation', 'condition', 'transfer', 'implementation'])
    expect(deriveRelationEvidence(null, NOW).every(item => item.state === 'none' && item.reason.includes('不能据此宣称'))).toBe(true)
  })
})
