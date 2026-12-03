import {
  isReviewCard, newReviewCard, reviewCard, type ReviewCard, type ReviewRating,
} from './deepTutorScheduler'
import { workspaceStorageKey } from './deepTutorCapabilities'

/**
 * `CONTRACT-teaching-local-v1`: the browser-local teaching record.
 *
 * Only teaching evidence lives here. Problem drafts, the guided session, plain
 * review notes and Agent state keep their own owners and keys. Reads never
 * write; a new record is written on the first user command, with revision 1.
 */
export const TEACHING_STORAGE_VERSION = 1 as const
const TEACHING_KEY = 'algocoach.teaching'

export type TeachingAttemptKind = 'prediction' | 'experiment' | 'transfer' | 'boundary' | 'recall'
export type TeachingAttemptOutcome = 'matched' | 'not_matched' | 'observed'
export type TeachingAssistance = 'none' | 'hint' | 'revealed'
export type TeachingLessonStatus = 'in_progress' | 'completed'

/** Structured, whitelisted answers only; free-form explanations stay page-local. */
export type TeachingAnswerValue =
  | string
  | number
  | boolean
  | Array<string | number>
  | Record<string, string | number | boolean | Array<string | number>>

export interface TeachingAttempt {
  id: string
  lessonId: string
  stepId: string
  contentVersion: number
  attemptNo: number
  kind: TeachingAttemptKind
  outcome: TeachingAttemptOutcome
  assistance: TeachingAssistance
  answer?: TeachingAnswerValue
  answerId?: string
  at: string
}

/** First and latest valid submission; `latest` is omitted when it is the first one. */
export interface TeachingStepAttempts {
  first: TeachingAttempt
  latest?: TeachingAttempt
  attemptNo: number
}

export interface TeachingLessonProgress {
  contentVersion: number
  stepId: string
  status: TeachingLessonStatus
  updatedAt: string
  draft: Record<string, TeachingAnswerValue>
  attemptsByStep: Record<string, TeachingStepAttempts>
}

export interface TeachingReviewRound {
  roundKey: string
  answer: TeachingAnswerValue
  at: string
  hintLevel: 0 | 1 | 2
}

export interface TeachingReviewState {
  lessonId: string
  relationId: string
  variantId: string
  card: ReviewCard
  round?: TeachingReviewRound
  lastRating?: { rating: ReviewRating; at: string; roundKey: string }
}

export interface TeachingRecord {
  version: typeof TEACHING_STORAGE_VERSION
  revision: number
  lessons: Record<string, TeachingLessonProgress>
  reviewCards: Record<string, TeachingReviewState>
}

export type TeachingReadResult =
  | { status: 'empty' }
  | { status: 'unreadable'; reason: 'corrupt' | 'future' | 'invalid' }
  | { status: 'ready'; record: TeachingRecord }

export type TeachingWriteResult =
  | { ok: true; record: TeachingRecord }
  | { ok: false; reason: 'conflict' | 'storage' | 'unreadable' }

export function teachingStorageKey(): string {
  return workspaceStorageKey(TEACHING_KEY)
}

export function emptyTeachingRecord(): TeachingRecord {
  return { version: TEACHING_STORAGE_VERSION, revision: 0, lessons: {}, reviewCards: {} }
}

export function readTeachingRecord(): TeachingReadResult {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(teachingStorageKey())
  } catch {
    return { status: 'unreadable', reason: 'corrupt' }
  }
  if (raw === null) return { status: 'empty' }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { status: 'unreadable', reason: 'corrupt' }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { status: 'unreadable', reason: 'invalid' }
  }
  const envelope = parsed as { version?: unknown }
  if (typeof envelope.version === 'number' && envelope.version > TEACHING_STORAGE_VERSION) {
    return { status: 'unreadable', reason: 'future' }
  }
  if (envelope.version !== TEACHING_STORAGE_VERSION) return { status: 'unreadable', reason: 'invalid' }
  const record = parseRecord(parsed)
  return record ? { status: 'ready', record } : { status: 'unreadable', reason: 'invalid' }
}

/**
 * Reads, applies a pure transformation and persists once. `expectedRevision`
 * rejects a write prepared against an older tab's snapshot; unknown lesson
 * entries survive because callers spread the existing map and never rebuild it.
 */
export function commitTeachingRecord(
  mutate: (record: TeachingRecord) => TeachingRecord | null,
  options: { expectedRevision?: number } = {},
): TeachingWriteResult {
  const current = readTeachingRecord()
  if (current.status === 'unreadable') return { ok: false, reason: 'unreadable' }
  const base = current.status === 'empty' ? emptyTeachingRecord() : current.record
  if (options.expectedRevision !== undefined && base.revision !== options.expectedRevision) {
    return { ok: false, reason: 'conflict' }
  }
  const next = mutate(base)
  if (next === null) return { ok: true, record: base }
  const record: TeachingRecord = { ...next, version: TEACHING_STORAGE_VERSION, revision: base.revision + 1 }
  try {
    window.localStorage.setItem(teachingStorageKey(), JSON.stringify(record))
  } catch {
    return { ok: false, reason: 'storage' }
  }
  return { ok: true, record }
}

export function latestAttempt(attempts: TeachingStepAttempts | undefined): TeachingAttempt | undefined {
  if (!attempts) return undefined
  return attempts.latest ?? attempts.first
}

export function teachingAttemptId(
  lessonId: string,
  stepId: string,
  contentVersion: number,
  attemptNo: number,
): string {
  return [lessonId, stepId, `v${contentVersion}`, `a${attemptNo}`].join('::')
}

/** Builds the next attempt for a step without losing the independent first attempt. */
export function recordStepAttempt(
  lesson: TeachingLessonProgress,
  input: Omit<TeachingAttempt, 'id' | 'attemptNo' | 'contentVersion'>,
): { lesson: TeachingLessonProgress; attempt: TeachingAttempt } {
  const previous = lesson.attemptsByStep[input.stepId]
  const attemptNo = (previous?.attemptNo ?? 0) + 1
  const attempt: TeachingAttempt = {
    ...input,
    id: teachingAttemptId(input.lessonId, input.stepId, lesson.contentVersion, attemptNo),
    contentVersion: lesson.contentVersion,
    attemptNo,
  }
  const attempts: TeachingStepAttempts = previous
    ? { first: previous.first, latest: attempt, attemptNo }
    : { first: attempt, attemptNo }
  return {
    lesson: {
      ...lesson,
      stepId: attempt.stepId,
      updatedAt: attempt.at,
      attemptsByStep: { ...lesson.attemptsByStep, [attempt.stepId]: attempts },
    },
    attempt,
  }
}

export function teachingReviewCardId(lessonId: string, relationId: string, variantId: string): string {
  return [lessonId, relationId, variantId].join('::')
}

export interface DueTeachingReview {
  cardId: string
  lessonId: string
  relationId: string
  variantId: string
  due: string
  state: TeachingReviewState
}

export function dueTeachingReviews(
  record: TeachingRecord | null,
  now: Date,
): DueTeachingReview[] {
  if (!record) return []
  return Object.entries(record.reviewCards)
    .filter(([, state]) => Date.parse(state.card.due) <= now.getTime())
    .sort((a, b) => Date.parse(a[1].card.due) - Date.parse(b[1].card.due) || a[0].localeCompare(b[0]))
    .map(([cardId, state]) => ({
      cardId,
      lessonId: state.lessonId,
      relationId: state.relationId,
      variantId: state.variantId,
      due: state.card.due,
      state,
    }))
}

/**
 * Creates the course review card once. Re-entering or re-completing a lesson
 * never resets an already scheduled or rated card.
 */
export function ensureTeachingReviewCard(
  record: TeachingRecord,
  input: { lessonId: string; relationId: string; variantId: string; now: Date },
): TeachingRecord {
  const cardId = teachingReviewCardId(input.lessonId, input.relationId, input.variantId)
  if (record.reviewCards[cardId]) return record
  return {
    ...record,
    reviewCards: {
      ...record.reviewCards,
      [cardId]: {
        lessonId: input.lessonId,
        relationId: input.relationId,
        variantId: input.variantId,
        card: newReviewCard(input.now),
      },
    },
  }
}

export type TeachingReviewWrite =
  | { ok: true; record: TeachingRecord; state: TeachingReviewState }
  | { ok: false; reason: 'not_found' | 'not_due' | 'already_rated' | 'conflict' | 'storage' | 'unreadable' }

/** Saves an in-progress review answer keyed by card + the due date of this round. */
export function saveTeachingReviewAnswer(
  cardId: string,
  answer: TeachingAnswerValue,
  hintLevel: 0 | 1 | 2,
  now: Date,
): TeachingReviewWrite {
  const current = readTeachingRecord()
  if (current.status === 'unreadable') return { ok: false, reason: 'unreadable' }
  const existing = current.status === 'ready' ? current.record.reviewCards[cardId] : undefined
  if (!existing) return { ok: false, reason: 'not_found' }
  if (Date.parse(existing.card.due) > now.getTime()) return { ok: false, reason: 'not_due' }
  const roundKey = teachingRoundKey(cardId, existing.card.due)
  const result = commitTeachingRecord(record => {
    const state = record.reviewCards[cardId]
    if (!state || Date.parse(state.card.due) > now.getTime()) return null
    return {
      ...record,
      reviewCards: {
        ...record.reviewCards,
        [cardId]: { ...state, round: { roundKey, answer, at: now.toISOString(), hintLevel } },
      },
    }
  }, { expectedRevision: current.status === 'ready' ? current.record.revision : 0 })
  if (!result.ok) return { ok: false, reason: result.reason }
  const state = result.record.reviewCards[cardId]
  if (!state) return { ok: false, reason: 'not_found' }
  return { ok: true, record: result.record, state }
}

/**
 * Rates a due card once per round. A rating is ignored when another tab
 * already advanced this card, or when this round was already rated.
 */
export function rateTeachingReview(
  cardId: string,
  rating: ReviewRating,
  now: Date,
): TeachingReviewWrite {
  const current = readTeachingRecord()
  if (current.status === 'unreadable') return { ok: false, reason: 'unreadable' }
  const existing = current.status === 'ready' ? current.record.reviewCards[cardId] : undefined
  if (!existing) return { ok: false, reason: 'not_found' }
  if (Date.parse(existing.card.due) > now.getTime()) {
    return { ok: false, reason: existing.lastRating ? 'already_rated' : 'not_due' }
  }
  const roundKey = teachingRoundKey(cardId, existing.card.due)
  if (existing.lastRating?.roundKey === roundKey) return { ok: false, reason: 'already_rated' }
  const result = commitTeachingRecord(record => {
    const state = record.reviewCards[cardId]
    if (!state || Date.parse(state.card.due) > now.getTime()) return null
    if (state.lastRating?.roundKey === teachingRoundKey(cardId, state.card.due)) return null
    return {
      ...record,
      reviewCards: {
        ...record.reviewCards,
        [cardId]: {
          ...state,
          card: reviewCard(state.card, rating, now),
          lastRating: { rating, at: now.toISOString(), roundKey },
          round: undefined,
        },
      },
    }
  }, { expectedRevision: current.status === 'ready' ? current.record.revision : 0 })
  if (!result.ok) {
    if (result.reason === 'conflict') {
      const reread = readTeachingRecord()
      const live = reread.status === 'ready' ? reread.record.reviewCards[cardId] : undefined
      if (!live) return { ok: false, reason: 'not_found' }
      if (Date.parse(live.card.due) > now.getTime()) return { ok: false, reason: 'not_due' }
      return { ok: false, reason: 'already_rated' }
    }
    return { ok: false, reason: result.reason }
  }
  const state = result.record.reviewCards[cardId]
  if (!state) return { ok: false, reason: 'not_found' }
  return { ok: true, record: result.record, state }
}

export function teachingRoundKey(cardId: string, due: string): string {
  return `${cardId}@${due}`
}

export function isTeachingAnswerValue(value: unknown): value is TeachingAnswerValue {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return true
  if (Array.isArray(value)) return value.every(item => typeof item === 'string' || typeof item === 'number')
  if (!value || typeof value !== 'object') return false
  return Object.values(value as Record<string, unknown>).every(item =>
    typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean'
    || (Array.isArray(item) && item.every(entry => typeof entry === 'string' || typeof entry === 'number')))
}

export function subscribeTeachingStorage(listener: () => void): () => void {
  const key = teachingStorageKey()
  const handler = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener()
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}

function parseRecord(value: unknown): TeachingRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<TeachingRecord>
  if (candidate.version !== TEACHING_STORAGE_VERSION) return null
  if (!Number.isSafeInteger(candidate.revision) || (candidate.revision ?? -1) < 0) return null
  if (!candidate.lessons || typeof candidate.lessons !== 'object' || Array.isArray(candidate.lessons)) return null
  if (!candidate.reviewCards || typeof candidate.reviewCards !== 'object' || Array.isArray(candidate.reviewCards)) return null
  const lessons: Record<string, TeachingLessonProgress> = {}
  for (const [lessonId, raw] of Object.entries(candidate.lessons as Record<string, unknown>)) {
    const lesson = parseLesson(raw)
    if (!lesson) return null
    lessons[lessonId] = lesson
  }
  const reviewCards: Record<string, TeachingReviewState> = {}
  for (const [cardId, raw] of Object.entries(candidate.reviewCards as Record<string, unknown>)) {
    const state = parseReviewState(raw)
    if (!state) return null
    reviewCards[cardId] = state
  }
  return { version: TEACHING_STORAGE_VERSION, revision: candidate.revision as number, lessons, reviewCards }
}

function parseLesson(value: unknown): TeachingLessonProgress | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const lesson = value as Partial<TeachingLessonProgress>
  if (!Number.isSafeInteger(lesson.contentVersion) || (lesson.contentVersion ?? 0) < 1) return null
  if (typeof lesson.stepId !== 'string' || !lesson.stepId) return null
  if (lesson.status !== 'in_progress' && lesson.status !== 'completed') return null
  if (typeof lesson.updatedAt !== 'string' || !Number.isFinite(Date.parse(lesson.updatedAt))) return null
  if (!lesson.draft || typeof lesson.draft !== 'object' || Array.isArray(lesson.draft)) return null
  if (!lesson.attemptsByStep || typeof lesson.attemptsByStep !== 'object' || Array.isArray(lesson.attemptsByStep)) return null
  if (!Object.values(lesson.draft).every(isTeachingAnswerValue)) return null
  const attemptsByStep: Record<string, TeachingStepAttempts> = {}
  for (const [stepId, raw] of Object.entries(lesson.attemptsByStep as Record<string, unknown>)) {
    const attempts = parseStepAttempts(raw)
    if (!attempts) return null
    attemptsByStep[stepId] = attempts
  }
  // Keep unknown fields so a record written by a newer P-phase is not rewritten lossily.
  return {
    ...(value as TeachingLessonProgress),
    contentVersion: lesson.contentVersion as number,
    stepId: lesson.stepId,
    status: lesson.status,
    updatedAt: lesson.updatedAt,
    draft: lesson.draft as Record<string, TeachingAnswerValue>,
    attemptsByStep,
  }
}

function parseStepAttempts(value: unknown): TeachingStepAttempts | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const attempts = value as Partial<TeachingStepAttempts>
  if (!Number.isSafeInteger(attempts.attemptNo) || (attempts.attemptNo ?? 0) < 1) return null
  if (!parseAttempt(attempts.first)) return null
  if (attempts.latest !== undefined && !parseAttempt(attempts.latest)) return null
  return {
    first: attempts.first,
    latest: attempts.latest,
    attemptNo: attempts.attemptNo as number,
  }
}

function parseAttempt(value: unknown): value is TeachingAttempt {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const attempt = value as Partial<TeachingAttempt>
  const kinds: TeachingAttemptKind[] = ['prediction', 'experiment', 'transfer', 'boundary', 'recall']
  const outcomes: TeachingAttemptOutcome[] = ['matched', 'not_matched', 'observed']
  const assistances: TeachingAssistance[] = ['none', 'hint', 'revealed']
  return typeof attempt.id === 'string' && typeof attempt.lessonId === 'string'
    && typeof attempt.stepId === 'string' && Number.isSafeInteger(attempt.contentVersion)
    && Number.isSafeInteger(attempt.attemptNo) && (attempt.attemptNo ?? 0) >= 1
    && kinds.includes(attempt.kind as TeachingAttemptKind)
    && outcomes.includes(attempt.outcome as TeachingAttemptOutcome)
    && assistances.includes(attempt.assistance as TeachingAssistance)
    && (attempt.answer === undefined || isTeachingAnswerValue(attempt.answer))
    && (attempt.answerId === undefined || typeof attempt.answerId === 'string')
    && typeof attempt.at === 'string' && Number.isFinite(Date.parse(attempt.at))
}

function parseReviewState(value: unknown): TeachingReviewState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const state = value as Partial<TeachingReviewState>
  if (typeof state.lessonId !== 'string' || typeof state.relationId !== 'string'
    || typeof state.variantId !== 'string' || !isReviewCard(state.card)) return null
  if (state.round !== undefined) {
    const round = state.round
    if (typeof round.roundKey !== 'string' || typeof round.at !== 'string'
      || !Number.isFinite(Date.parse(round.at)) || ![0, 1, 2].includes(round.hintLevel)
      || !isTeachingAnswerValue(round.answer)) return null
  }
  if (state.lastRating !== undefined) {
    const rating = state.lastRating
    if (![1, 2, 3, 4].includes(rating.rating) || typeof rating.at !== 'string'
      || !Number.isFinite(Date.parse(rating.at)) || typeof rating.roundKey !== 'string') return null
  }
  return {
    ...(value as TeachingReviewState),
    lessonId: state.lessonId,
    relationId: state.relationId,
    variantId: state.variantId,
    card: state.card,
    round: state.round,
    lastRating: state.lastRating,
  }
}
