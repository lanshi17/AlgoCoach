import { afterEach, describe, expect, it } from 'vitest'
import { buildLearningActionInput, selectLearningAction, type LearningActionInput } from './teachingHome'
import { commitTeachingRecord, ensureTeachingReviewCard, recordStepAttempt } from './teachingSession'

const NOW = new Date('2026-01-01T00:00:00.000Z')

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

function input(overrides: Partial<LearningActionInput> = {}): LearningActionInput {
  return {
    now: NOW,
    focus: { active: false, problemKey: null },
    lessons: [],
    guidedAvailable: false,
    problem: null,
    dueNotes: [],
    dueCards: [],
    teachingReadable: true,
    introSeen: false,
    nextLesson: null,
    ...overrides,
  }
}

describe('selectLearningAction priority', () => {
  it('keeps an active focus above everything else', () => {
    const action = selectLearningAction(input({
      focus: { active: true, problemKey: 'LEETCODE:two-sum' },
      lessons: [{ lessonId: 'bfs-foundations', title: '课程', stepId: 'maze-predict', updatedAt: NOW.toISOString() }],
      guidedAvailable: true,
      problem: { key: 'LEETCODE:two-sum', title: 'Two Sum', hasUserEdit: true, focusSeconds: 10, completed: false },
      dueNotes: [{ problemId: 'note', title: '笔记', due: NOW.toISOString() }],
    }))
    expect(action.kind).toBe('focus')
    expect(action.id).toBe('focus:LEETCODE:two-sum')
  })

  it('resumes the most recent unfinished lesson and breaks ties by lesson id', () => {
    const older = selectLearningAction(input({
      lessons: [
        { lessonId: 'round-robin', title: '调度', stepId: 'rr-predict', updatedAt: '2026-01-01T00:00:00.000Z' },
        { lessonId: 'bfs-foundations', title: 'BFS', stepId: 'maze-trace', updatedAt: '2025-12-31T00:00:00.000Z' },
      ],
      guidedAvailable: true,
    }))
    expect(older).toMatchObject({ kind: 'resume-lesson', lessonId: 'round-robin', stepId: 'rr-predict' })

    const tied = selectLearningAction(input({
      lessons: [
        { lessonId: 'round-robin', title: '调度', stepId: 'rr-predict', updatedAt: NOW.toISOString() },
        { lessonId: 'bfs-foundations', title: 'BFS', stepId: 'maze-trace', updatedAt: NOW.toISOString() },
      ],
    }))
    expect(tied.lessonId).toBe('bfs-foundations')
  })

  it('prefers a valid guided session over an edited problem', () => {
    const action = selectLearningAction(input({
      guidedAvailable: true,
      problem: { key: 'LEETCODE:x', title: 'X', hasUserEdit: true, focusSeconds: 0, completed: false },
    }))
    expect(action.kind).toBe('resume-guided')
  })

  it('continues an edited or timed problem before due reviews', () => {
    const edited = selectLearningAction(input({
      problem: { key: 'LEETCODE:x', title: 'X', hasUserEdit: true, focusSeconds: 0, completed: false },
      dueNotes: [{ problemId: 'note', title: '笔记', due: NOW.toISOString() }],
    }))
    expect(edited.kind).toBe('continue-problem')
    expect(edited.problemKey).toBe('LEETCODE:x')

    const timed = selectLearningAction(input({
      problem: { key: 'LEETCODE:x', title: 'X', hasUserEdit: false, focusSeconds: 60, completed: false },
    }))
    expect(timed.kind).toBe('continue-problem')
  })

  it('does not continue a problem with a formal completion', () => {
    const action = selectLearningAction(input({
      problem: { key: 'LEETCODE:x', title: 'X', hasUserEdit: true, focusSeconds: 60, completed: true },
      dueNotes: [{ problemId: 'note', title: '笔记', due: NOW.toISOString() }],
    }))
    expect(action.kind).toBe('due-review')
  })

  it('takes the earliest due item, with notes before lesson cards and ids as the tie-break', () => {
    const noteFirst = selectLearningAction(input({
      dueNotes: [{ problemId: 'b-note', title: '笔记', due: '2026-01-02T00:00:00.000Z' }],
      dueCards: [{ cardId: 'a-card', lessonId: 'bfs-foundations', relationId: 'r', due: '2026-01-02T00:00:00.000Z', reason: '已到期' }],
    }))
    expect(noteFirst).toMatchObject({ kind: 'due-review', source: 'note', problemKey: 'b-note' })

    const earlierCard = selectLearningAction(input({
      dueNotes: [{ problemId: 'note', title: '笔记', due: '2026-01-03T00:00:00.000Z' }],
      dueCards: [{ cardId: 'card', lessonId: 'bfs-foundations', relationId: 'r', due: '2026-01-02T00:00:00.000Z', reason: '上次把最少步数当成了最低代价' }],
    }))
    expect(earlierCard).toMatchObject({ kind: 'due-review', source: 'lesson', cardId: 'card', reason: '上次把最少步数当成了最低代价' })
  })

  it('starts the short practice for a new user and for unreadable teaching data', () => {
    const fresh = selectLearningAction(input())
    expect(fresh).toMatchObject({ kind: 'short-practice', lessonId: 'bfs-foundations' })

    const unreadable = selectLearningAction(input({ teachingReadable: false }))
    expect(unreadable.kind).toBe('short-practice')
    expect(unreadable.reason).toContain('不会保存')
  })

  it('starts the next lesson after the intro and falls back to coding when none is left', () => {
    const next = selectLearningAction(input({
      introSeen: true,
      nextLesson: { lessonId: 'round-robin', title: '时间片轮转' },
    }))
    expect(next).toMatchObject({ kind: 'start-lesson', lessonId: 'round-robin' })

    const coding = selectLearningAction(input({ introSeen: true }))
    expect(coding.kind).toBe('coding-practice')
  })

  it('does not read storage or the clock inside the selector', () => {
    const action = selectLearningAction(input({ now: new Date('2020-01-01T00:00:00.000Z') }))
    expect(action.kind).toBe('short-practice')
    expect(action.id).toBe('practice:bfs-foundations')
  })
})

describe('buildLearningActionInput progress normalization', () => {
  it('turns a completed P1 intro into a resumable trace step', () => {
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
    const built = buildLearningActionInput(NOW)
    expect(built.lessons).toEqual([{
      lessonId: 'bfs-foundations',
      title: '一层一层地找最近',
      stepId: 'maze-trace',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }])
    expect(built.introSeen).toBe(true)
    expect(built.nextLesson?.lessonId).toBe('bfs-foundations')
  })

  it('ignores unknown course records when deciding whether the intro was seen', () => {
    const created = commitTeachingRecord(record => ({
      ...record,
      lessons: {
        ...record.lessons,
        'removed-course': {
          contentVersion: 1, stepId: 'x', status: 'in_progress',
          updatedAt: '2026-01-01T00:00:00.000Z', draft: {}, attemptsByStep: {},
        },
      },
    }))
    expect(created.ok).toBe(true)
    const built = buildLearningActionInput(NOW)
    expect(built.lessons).toEqual([])
    expect(built.introSeen).toBe(false)
  })
})

describe('buildLearningActionInput progress snapshot', () => {
  it('summarises the current step, saved evidence and the next review card', () => {
    const created = commitTeachingRecord(record => {
      const lesson = {
        contentVersion: 2, stepId: 'word-transfer', status: 'in_progress' as const,
        updatedAt: NOW.toISOString(), draft: {}, attemptsByStep: {},
      }
      const recorded = recordStepAttempt(lesson, {
        lessonId: 'bfs-foundations', stepId: 'maze-predict', kind: 'prediction',
        outcome: 'not_matched', assistance: 'none', answer: ['1,2'], at: NOW.toISOString(),
      })
      return ensureTeachingReviewCard({
        ...record,
        lessons: { ...record.lessons, 'bfs-foundations': { ...recorded.lesson, stepId: 'word-transfer' } },
      }, {
        lessonId: 'bfs-foundations', relationId: 'bfs-equal-cost-shortest-path',
        variantId: 'weighted-sxt', now: NOW,
      })
    })
    expect(created.ok).toBe(true)
    const built = buildLearningActionInput(NOW)
    expect(built.progress).toMatchObject({
      lessonId: 'bfs-foundations',
      lessonTitle: '一层一层地找最近',
      stepTitle: '迁移：单词变换',
      stepIndex: 2,
      stepTotal: 5,
      savedEvidence: 1,
      completedLessons: 0,
      totalLessons: 2,
      nextReview: { title: 'BFS 只在等正代价时等于最短路', dueNow: false },
    })
  })

  it('keeps an unreadable record out of the progress summary', () => {
    localStorage.setItem('algocoach.teaching', '{broken')
    const built = buildLearningActionInput(NOW)
    expect(built.teachingReadable).toBe(false)
    expect(built.progress).toMatchObject({ lessonId: null, savedEvidence: 0, completedLessons: 0 })
  })
})
