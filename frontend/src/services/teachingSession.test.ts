import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  commitTeachingRecord, dueTeachingReviews, ensureTeachingReviewCard, rateTeachingReview,
  readTeachingRecord, recordStepAttempt, saveTeachingReviewAnswer, saveTeachingReviewHint,
  teachingReviewCardId, teachingRoundKey, teachingStorageKey,
  type TeachingAttempt, type TeachingLessonProgress, type TeachingRecord,
} from './teachingSession'

const KEY = 'algocoach.teaching'
const NOW = new Date('2026-01-01T00:00:00.000Z')

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

function attemptInput(stepId = 'maze-predict', answer: TeachingAttempt['answer'] = ['1,3']): Omit<TeachingAttempt, 'id' | 'attemptNo' | 'contentVersion'> {
  return {
    lessonId: 'bfs-foundations',
    stepId,
    kind: 'prediction',
    outcome: 'matched',
    assistance: 'none',
    answer,
    at: NOW.toISOString(),
  }
}

function seedLesson(): TeachingLessonProgress {
  return {
    contentVersion: 2,
    stepId: 'maze-predict',
    status: 'in_progress',
    updatedAt: NOW.toISOString(),
    draft: {},
    attemptsByStep: {},
  }
}

interface RawNested { [key: string]: unknown }
interface RawRecord {
  lessons: Record<string, RawNested>
  reviewCards: Record<string, RawNested>
  [key: string]: unknown
}

function mutateRawRecord(mutate: (raw: RawRecord) => void): string {
  const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as RawRecord
  mutate(raw)
  const text = JSON.stringify(raw)
  localStorage.setItem(KEY, text)
  return text
}

describe('teaching record contract', () => {
  it('reads an empty key without writing anything', () => {
    expect(readTeachingRecord()).toEqual({ status: 'empty' })
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('starts at revision 1 on the first write and increments once per successful write', () => {
    const first = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': seedLesson() },
    }))
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.record.revision).toBe(1)
    const second = commitTeachingRecord(record => ({ ...record, revision: record.revision }), { expectedRevision: 1 })
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.record.revision).toBe(2)
  })

  it('rejects a write prepared against an older revision', () => {
    commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': seedLesson() },
    }))
    const stale = commitTeachingRecord(record => ({ ...record }), { expectedRevision: 0 })
    expect(stale).toEqual({ ok: false, reason: 'conflict' })
  })

  it('preserves corrupt and future values instead of rebuilding them', () => {
    localStorage.setItem(KEY, '{broken')
    expect(readTeachingRecord()).toEqual({ status: 'unreadable', reason: 'corrupt' })
    expect(localStorage.getItem(KEY)).toBe('{broken')

    const future = JSON.stringify({ version: 99, revision: 3, lessons: {}, reviewCards: {} })
    localStorage.setItem(KEY, future)
    expect(readTeachingRecord()).toEqual({ status: 'unreadable', reason: 'future' })
    expect(localStorage.getItem(KEY)).toBe(future)
    expect(commitTeachingRecord(record => record)).toEqual({ ok: false, reason: 'unreadable' })
  })

  it('keeps one storage copy when the first and latest answer are the same', () => {
    const lesson = recordStepAttempt(seedLesson(), attemptInput()).lesson
    expect(lesson.attemptsByStep['maze-predict'].first.answer).toEqual(['1,3'])
    expect(lesson.attemptsByStep['maze-predict'].latest).toBeUndefined()
    expect(lesson.attemptsByStep['maze-predict'].attemptNo).toBe(1)
  })

  it('keeps the independent first answer when a retry succeeds', () => {
    const first = recordStepAttempt(seedLesson(), { ...attemptInput(), outcome: 'not_matched', answer: [] })
    const second = recordStepAttempt(first.lesson, attemptInput())
    const attempts = second.lesson.attemptsByStep['maze-predict']
    expect(attempts.first.outcome).toBe('not_matched')
    expect(attempts.first.answer).toEqual([])
    expect(attempts.latest?.outcome).toBe('matched')
    expect(attempts.attemptNo).toBe(2)
    expect(attempts.latest?.id).toBe('bfs-foundations::maze-predict::v2::a2')
  })

  it('keeps unknown lesson entries when another lesson is written', () => {
    const future: TeachingLessonProgress = Object.assign(seedLesson(), { extra: 'keep' })
    const first = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'future-lesson': future },
    }))
    expect(first.ok).toBe(true)
    const second = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'round-robin': seedLesson() },
    }))
    expect(second.ok).toBe(true)
    const read = readTeachingRecord()
    expect(read.status).toBe('ready')
    if (read.status !== 'ready') return
    expect(read.record.lessons['future-lesson']).toMatchObject({ extra: 'keep' })
    expect(read.record.lessons['round-robin']).toBeDefined()
  })

  it('does not overwrite saved progress when setItem fails', () => {
    const first = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': seedLesson() },
    }))
    expect(first.ok).toBe(true)
    const before = localStorage.getItem(KEY)
    const setItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === KEY) throw new Error('quota exceeded')
      setItem.call(localStorage, key, value)
    })
    const failed = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': { ...seedLesson(), stepId: 'recap' } },
    }), { expectedRevision: first.ok ? first.record.revision : 0 })
    expect(failed).toEqual({ ok: false, reason: 'storage' })
    expect(localStorage.getItem(KEY)).toBe(before)
  })

  it('isolates records by workspace', () => {
    localStorage.setItem('algocoach.workspaceId', 'contest')
    const created = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': seedLesson() },
    }))
    expect(created.ok).toBe(true)
    localStorage.setItem('algocoach.workspaceId', 'local-default')
    expect(readTeachingRecord()).toEqual({ status: 'empty' })
    localStorage.setItem('algocoach.workspaceId', 'contest')
    expect(readTeachingRecord().status).toBe('ready')
  })

  it('rejects a pinned write after switching workspaces even at the same revision', () => {
    localStorage.setItem('algocoach.workspaceId', 'contest')
    const contest = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': seedLesson() },
    }), { workspaceId: 'contest' })
    expect(contest.ok && contest.record.revision).toBe(1)

    localStorage.setItem('algocoach.workspaceId', 'local-default')
    const local = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': seedLesson() },
    }), { workspaceId: 'local-default' })
    expect(local.ok && local.record.revision).toBe(1)

    const contestKey = teachingStorageKey('contest')
    const beforeContest = localStorage.getItem(contestKey)
    const beforeLocal = localStorage.getItem(KEY)
    const stale = commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': { ...seedLesson(), stepId: 'recap' } },
    }), { workspaceId: 'contest', expectedRevision: 1 })
    expect(stale).toEqual({ ok: false, reason: 'workspace_changed' })
    expect(localStorage.getItem(contestKey)).toBe(beforeContest)
    expect(localStorage.getItem(KEY)).toBe(beforeLocal)

    localStorage.setItem('algocoach.workspaceId', 'contest')
    expect(readTeachingRecord('contest').status).toBe('ready')
    expect(readTeachingRecord('local-default').status).toBe('ready')
  })

  it('degrades a null review round and null rating while preserving the rest', () => {
    commitTeachingRecord(record => ensureTeachingReviewCard(record, {
      lessonId: 'bfs-foundations',
      relationId: 'bfs-equal-cost-shortest-path',
      variantId: 'weighted-sxt',
      now: NOW,
    }))
    const cardId = teachingReviewCardId('bfs-foundations', 'bfs-equal-cost-shortest-path', 'weighted-sxt')
    mutateRawRecord(raw => {
      raw.reviewCards[cardId].round = null
      raw.reviewCards[cardId].lastRating = null
    })
    const read = readTeachingRecord()
    expect(read.status).toBe('ready')
    if (read.status !== 'ready') return
    const state = read.record.reviewCards[cardId]
    expect(state.round).toBeUndefined()
    expect(state.lastRating).toBeUndefined()
    expect(state.card.reviewCount).toBe(0)
    expect(state.relationId).toBe('bfs-equal-cost-shortest-path')
  })

  it('reports nested null and wrong shapes as unreadable without rewriting the raw value', () => {
    commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': seedLesson() },
    }))
    const cardId = teachingReviewCardId('bfs-foundations', 'bfs-equal-cost-shortest-path', 'weighted-sxt')
    commitTeachingRecord(record => ensureTeachingReviewCard(record, {
      lessonId: 'bfs-foundations',
      relationId: 'bfs-equal-cost-shortest-path',
      variantId: 'weighted-sxt',
      now: NOW,
    }))

    const badLesson = mutateRawRecord(raw => {
      raw.lessons['bfs-foundations'].draft = null
    })
    expect(readTeachingRecord()).toEqual({ status: 'unreadable', reason: 'invalid' })
    expect(localStorage.getItem(KEY)).toBe(badLesson)

    const badRound = mutateRawRecord(raw => {
      raw.lessons['bfs-foundations'].draft = {}
      raw.reviewCards[cardId].round = 'not-a-round'
    })
    expect(readTeachingRecord()).toEqual({ status: 'unreadable', reason: 'invalid' })
    expect(localStorage.getItem(KEY)).toBe(badRound)
  })

  it('parses and validates hintsByStep while treating it as optional', () => {
    const withHints: TeachingLessonProgress = { ...seedLesson(), hintsByStep: { 'maze-predict': 1, 'maze-trace': 2 } }
    commitTeachingRecord(record => ({
      ...record,
      lessons: { ...record.lessons, 'bfs-foundations': withHints },
    }))
    const read = readTeachingRecord()
    expect(read.status).toBe('ready')
    if (read.status !== 'ready') return
    expect(read.record.lessons['bfs-foundations'].hintsByStep).toEqual({ 'maze-predict': 1, 'maze-trace': 2 })

    const bad = mutateRawRecord(raw => {
      raw.lessons['bfs-foundations'].hintsByStep = { 'maze-predict': 3 }
    })
    expect(readTeachingRecord()).toEqual({ status: 'unreadable', reason: 'invalid' })
    expect(localStorage.getItem(KEY)).toBe(bad)
  })
})

describe('teaching review cards', () => {
  function seedRecord(now = NOW): TeachingRecord {
    const result = commitTeachingRecord(record => ensureTeachingReviewCard(record, {
      lessonId: 'bfs-foundations',
      relationId: 'bfs-equal-cost-shortest-path',
      variantId: 'weighted-sxt',
      now,
    }))
    if (!result.ok) throw new Error('seed failed')
    return result.record
  }

  const cardId = teachingReviewCardId('bfs-foundations', 'bfs-equal-cost-shortest-path', 'weighted-sxt')

  it('creates one card and never resets it on a second completion', () => {
    const first = seedRecord()
    const originalDue = first.reviewCards[cardId].card.due
    const second = commitTeachingRecord(record => ensureTeachingReviewCard(record, {
      lessonId: 'bfs-foundations',
      relationId: 'bfs-equal-cost-shortest-path',
      variantId: 'weighted-sxt',
      now: new Date('2026-02-01T00:00:00.000Z'),
    }))
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.record.reviewCards[cardId].card.due).toBe(originalDue)
  })

  it('does not rate before due, requires a saved answer, and rates once per round', () => {
    const seeded = seedRecord()
    const due = new Date(seeded.reviewCards[cardId].card.due)
    const roundKey = teachingRoundKey(cardId, seeded.reviewCards[cardId].card.due)
    expect(rateTeachingReview(cardId, 3, NOW, { expectedRound: roundKey })).toEqual({ ok: false, reason: 'not_due' })
    expect(rateTeachingReview(cardId, 3, due, { expectedRound: roundKey })).toEqual({ ok: false, reason: 'no_answer' })
    expect(roundKey).toContain(cardId)

    const saved = saveTeachingReviewAnswer(cardId, { minEdges: 1, minCost: 2, equivalence: 'positive' }, 0, due, {
      expectedRound: roundKey,
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const rated = rateTeachingReview(cardId, 3, due, {
      expectedRound: roundKey,
      expectedRevision: saved.record.revision,
    })
    expect(rated.ok).toBe(true)
    if (!rated.ok) return
    expect(rated.state.card.reviewCount).toBe(1)
    expect(rated.state.lastRating?.roundKey).toBe(roundKey)
    expect(rateTeachingReview(cardId, 4, due, { expectedRound: roundKey })).toEqual({ ok: false, reason: 'already_rated' })
  })

  it('saves an unanswered round answer and restores it after a reload', () => {
    const seeded = seedRecord()
    const due = new Date(seeded.reviewCards[cardId].card.due)
    const roundKey = teachingRoundKey(cardId, seeded.reviewCards[cardId].card.due)
    const saved = saveTeachingReviewAnswer(cardId, { minEdges: 1, minCost: 2, equivalence: 'positive' }, 1, due, {
      expectedRound: roundKey,
    })
    expect(saved.ok).toBe(true)
    const read = readTeachingRecord()
    expect(read.status).toBe('ready')
    if (read.status !== 'ready') return
    const round = read.record.reviewCards[cardId].round
    expect(round?.answer).toEqual({ minEdges: 1, minCost: 2, equivalence: 'positive' })
    expect(round?.hintLevel).toBe(1)
    expect(dueTeachingReviews(read.record, due).map(card => card.cardId)).toEqual([cardId])
  })

  it('keeps a pre-submit hint across reload and clears it when the answer is saved', () => {
    const seeded = seedRecord()
    const due = new Date(seeded.reviewCards[cardId].card.due)
    const roundKey = teachingRoundKey(cardId, seeded.reviewCards[cardId].card.due)
    const hinted = saveTeachingReviewHint(cardId, 2, due, { expectedRound: roundKey })
    expect(hinted.ok).toBe(true)
    const read = readTeachingRecord()
    expect(read.status).toBe('ready')
    if (read.status !== 'ready') return
    expect(read.record.reviewCards[cardId].round).toBeUndefined()
    expect(read.record.reviewCards[cardId].pendingHint).toMatchObject({ roundKey, hintLevel: 2 })

    const saved = saveTeachingReviewAnswer(cardId, { minEdges: 1, minCost: 2, equivalence: 'positive' }, 0, due, {
      expectedRound: roundKey,
      expectedRevision: read.record.revision,
    })
    expect(saved.ok).toBe(true)
    const after = readTeachingRecord()
    if (after.status !== 'ready') throw new Error('missing record')
    expect(after.record.reviewCards[cardId].pendingHint).toBeUndefined()
    expect(after.record.reviewCards[cardId].round?.hintLevel).toBe(2)
    expect(after.record.reviewCards[cardId].round?.answer).toEqual({ minEdges: 1, minCost: 2, equivalence: 'positive' })
  })

  it('never lets another page replace the saved answer for the same round', () => {
    const seeded = seedRecord()
    const due = new Date(seeded.reviewCards[cardId].card.due)
    const roundKey = teachingRoundKey(cardId, seeded.reviewCards[cardId].card.due)
    const first = saveTeachingReviewAnswer(cardId, { minEdges: 9, minCost: 9, equivalence: 'any' }, 0, due, {
      expectedRound: roundKey,
    })
    expect(first.ok).toBe(true)
    const before = localStorage.getItem(KEY)
    const second = saveTeachingReviewAnswer(cardId, { minEdges: 1, minCost: 2, equivalence: 'positive' }, 1, due, {
      expectedRound: roundKey,
      expectedRevision: seeded.revision,
    })
    expect(second).toEqual({ ok: false, reason: 'already_saved' })
    expect(saveTeachingReviewHint(cardId, 2, due, { expectedRound: roundKey })).toEqual({ ok: false, reason: 'already_saved' })
    expect(localStorage.getItem(KEY)).toBe(before)
    const read = readTeachingRecord()
    if (read.status !== 'ready') throw new Error('missing record')
    expect(read.record.reviewCards[cardId].round?.answer).toEqual({ minEdges: 9, minCost: 9, equivalence: 'any' })
  })

  it('keeps a stale page from touching the round that follows its rating', () => {
    const seeded = seedRecord()
    const due = new Date(seeded.reviewCards[cardId].card.due)
    const roundKey = teachingRoundKey(cardId, seeded.reviewCards[cardId].card.due)
    const saved = saveTeachingReviewAnswer(cardId, { minEdges: 1, minCost: 2, equivalence: 'positive' }, 0, due, {
      expectedRound: roundKey,
    })
    if (!saved.ok) throw new Error('save failed')
    const rated = rateTeachingReview(cardId, 3, due, {
      expectedRound: roundKey,
      expectedRevision: saved.record.revision,
    })
    if (!rated.ok) throw new Error('rate failed')
    const before = localStorage.getItem(KEY)

    const nextDue = new Date(rated.state.card.due)
    expect(saveTeachingReviewAnswer(cardId, { minEdges: 1, minCost: 2, equivalence: 'any' }, 0, nextDue, {
      expectedRound: roundKey,
    })).toEqual({ ok: false, reason: 'already_rated' })
    expect(rateTeachingReview(cardId, 4, nextDue, { expectedRound: roundKey })).toEqual({ ok: false, reason: 'already_rated' })
    expect(localStorage.getItem(KEY)).toBe(before)
  })

  it('rejects review writes pinned to a workspace that is no longer active', () => {
    localStorage.setItem('algocoach.workspaceId', 'contest')
    const seeded = seedRecord()
    const due = new Date(seeded.reviewCards[cardId].card.due)
    const roundKey = teachingRoundKey(cardId, seeded.reviewCards[cardId].card.due)
    const hinted = saveTeachingReviewHint(cardId, 1, due, { workspaceId: 'contest', expectedRound: roundKey })
    expect(hinted.ok).toBe(true)
    const contestKey = teachingStorageKey('contest')
    const before = localStorage.getItem(contestKey)

    localStorage.setItem('algocoach.workspaceId', 'local-default')
    const stale = saveTeachingReviewAnswer(cardId, { minEdges: 1, minCost: 2, equivalence: 'positive' }, 1, due, {
      workspaceId: 'contest',
      expectedRound: roundKey,
    })
    expect(stale).toEqual({ ok: false, reason: 'workspace_changed' })
    expect(localStorage.getItem(contestKey)).toBe(before)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('uses a fixed clock across the due boundary', () => {
    seedRecord()
    const justBefore = new Date(NOW.getTime() + 86400000 - 1)
    const atDue = new Date(NOW.getTime() + 86400000)
    const read = readTeachingRecord()
    if (read.status !== 'ready') throw new Error('missing record')
    expect(dueTeachingReviews(read.record, justBefore)).toEqual([])
    expect(dueTeachingReviews(read.record, atDue)).toHaveLength(1)
  })
})
