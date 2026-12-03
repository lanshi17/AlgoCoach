import {
  isReviewCard, newReviewCard, reviewCard, type ReviewCard, type ReviewRating,
} from './deepTutorScheduler'
import { getWorkspaceId, workspaceStorageKey } from './deepTutorCapabilities'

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
  /** Furthest help opened per step; 1 is a hint, 2 revealed the answer. Content changes reset it. */
  hintsByStep?: Record<string, 1 | 2>
}

export interface TeachingReviewRound {
  roundKey: string
  answer: TeachingAnswerValue
  at: string
  hintLevel: 0 | 1 | 2
}

/** Help opened before an answer is saved; the round key keeps it from leaking into a later round. */
export interface TeachingReviewPendingHint {
  roundKey: string
  hintLevel: 1 | 2
  at: string
}

export interface TeachingReviewState {
  lessonId: string
  relationId: string
  variantId: string
  card: ReviewCard
  round?: TeachingReviewRound
  lastRating?: { rating: ReviewRating; at: string; roundKey: string }
  pendingHint?: TeachingReviewPendingHint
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

export type TeachingWriteFailureReason = 'conflict' | 'storage' | 'unreadable' | 'workspace_changed'

export type TeachingWriteResult =
  | { ok: true; record: TeachingRecord }
  | { ok: false; reason: TeachingWriteFailureReason }

export function teachingStorageKey(workspaceId?: string): string {
  return workspaceStorageKey(TEACHING_KEY, workspaceId)
}

export function emptyTeachingRecord(): TeachingRecord {
  return { version: TEACHING_STORAGE_VERSION, revision: 0, lessons: {}, reviewCards: {} }
}

/**
 * Reads one workspace's record. Passing the workspace captured when a page
 * loaded keeps a later workspace switch from redirecting that page's read.
 */
export function readTeachingRecord(workspaceId?: string): TeachingReadResult {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(teachingStorageKey(workspaceId))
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
 *
 * `workspaceId` pins both the read and the write. When it no longer matches
 * the active workspace the command fails instead of landing in another one.
 */
export function commitTeachingRecord(
  mutate: (record: TeachingRecord) => TeachingRecord | null,
  options: { expectedRevision?: number; workspaceId?: string } = {},
): TeachingWriteResult {
  const workspaceId = options.workspaceId ?? getWorkspaceId()
  if (options.workspaceId !== undefined && options.workspaceId !== getWorkspaceId()) {
    return { ok: false, reason: 'workspace_changed' }
  }
  const current = readTeachingRecord(workspaceId)
  if (current.status === 'unreadable') return { ok: false, reason: 'unreadable' }
  const base = current.status === 'empty' ? emptyTeachingRecord() : current.record
  if (options.expectedRevision !== undefined && base.revision !== options.expectedRevision) {
    return { ok: false, reason: 'conflict' }
  }
  const next = mutate(base)
  if (next === null) return { ok: true, record: base }
  // localStorage has no compare-and-swap; re-check the pinned workspace as late as possible.
  if (getWorkspaceId() !== workspaceId) return { ok: false, reason: 'workspace_changed' }
  const record: TeachingRecord = { ...next, version: TEACHING_STORAGE_VERSION, revision: base.revision + 1 }
  try {
    window.localStorage.setItem(teachingStorageKey(workspaceId), JSON.stringify(record))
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

export type TeachingReviewFailureReason =
  | 'not_found'
  | 'not_due'
  | 'round_changed'
  | 'already_saved'
  | 'already_rated'
  | 'no_answer'
  | 'conflict'
  | 'storage'
  | 'unreadable'
  | 'workspace_changed'

export type TeachingReviewWrite =
  | { ok: true; record: TeachingRecord; state: TeachingReviewState }
  | { ok: false; reason: TeachingReviewFailureReason }

/**
 * A command token captured when the page loaded. `expectedRound` is
 * `teachingRoundKey(cardId, due)` for the round the page shows, so a page left
 * open across the next due cannot submit into the new round.
 */
export interface TeachingReviewWriteOptions {
  workspaceId?: string
  expectedRevision?: number
  expectedRound: string
}

type ReviewCommandKind = 'answer' | 'hint' | 'rate'

/**
 * Saves one answer for a still-due round. An answer already saved for this
 * round is never replaced by another page; hints opened before submitting are
 * cleared by the answer write, and a blank round can never be rated.
 */
export function saveTeachingReviewAnswer(
  cardId: string,
  answer: TeachingAnswerValue,
  hintLevel: 0 | 1 | 2,
  now: Date,
  options: TeachingReviewWriteOptions,
): TeachingReviewWrite {
  const context = reviewContext(cardId, options)
  if (!context.ok) return { ok: false, reason: context.reason }
  const blocked = precheckReviewCommand('answer', context.state, cardId, options, now)
  if (blocked) return { ok: false, reason: blocked }
  const roundKey = options.expectedRound
  const result = commitTeachingRecord(record => {
    const state = record.reviewCards[cardId]
    if (!state || teachingRoundKey(cardId, state.card.due) !== roundKey) return null
    if (state.round || state.lastRating?.roundKey === roundKey) return null
    if (Date.parse(state.card.due) > now.getTime()) return null
    const pending = state.pendingHint?.roundKey === roundKey ? state.pendingHint.hintLevel : 0
    const evidenceLevel = hintLevel > 0 ? hintLevel : pending
    return {
      ...record,
      reviewCards: {
        ...record.reviewCards,
        [cardId]: {
          ...state,
          round: { roundKey, answer, at: now.toISOString(), hintLevel: evidenceLevel },
          pendingHint: undefined,
        },
      },
    }
  }, commitOptions(options, context))
  if (!result.ok) {
    return { ok: false, reason: reviewFailure('answer', result, cardId, options) }
  }
  const state = result.record.reviewCards[cardId]
  if (!state) return { ok: false, reason: 'not_found' }
  if (result.record.revision === context.record.revision) {
    return { ok: false, reason: afterReviewWrite('answer', state, cardId, options.expectedRound) }
  }
  return { ok: true, record: result.record, state }
}

/**
 * Persists the help level a learner opened before submitting, so a refresh
 * restores it without creating an answer or overwriting a saved one.
 */
export function saveTeachingReviewHint(
  cardId: string,
  hintLevel: 1 | 2,
  now: Date,
  options: TeachingReviewWriteOptions,
): TeachingReviewWrite {
  const context = reviewContext(cardId, options)
  if (!context.ok) return { ok: false, reason: context.reason }
  const blocked = precheckReviewCommand('hint', context.state, cardId, options, now)
  if (blocked) return { ok: false, reason: blocked }
  const roundKey = options.expectedRound
  const result = commitTeachingRecord(record => {
    const state = record.reviewCards[cardId]
    if (!state || teachingRoundKey(cardId, state.card.due) !== roundKey) return null
    if (state.round || state.lastRating?.roundKey === roundKey) return null
    if (Date.parse(state.card.due) > now.getTime()) return null
    return {
      ...record,
      reviewCards: {
        ...record.reviewCards,
        [cardId]: {
          ...state,
          pendingHint: { roundKey, hintLevel, at: now.toISOString() },
        },
      },
    }
  }, commitOptions(options, context))
  if (!result.ok) {
    return { ok: false, reason: reviewFailure('hint', result, cardId, options) }
  }
  const state = result.record.reviewCards[cardId]
  if (!state) return { ok: false, reason: 'not_found' }
  if (result.record.revision === context.record.revision) {
    return { ok: false, reason: afterReviewWrite('hint', state, cardId, options.expectedRound) }
  }
  return { ok: true, record: result.record, state }
}

/**
 * Rates one saved answer for the round the page displayed. A rating without a
 * saved answer, against another round, or a second time is rejected; a stale
 * page cannot advance the next round's due date.
 */
export function rateTeachingReview(
  cardId: string,
  rating: ReviewRating,
  now: Date,
  options: TeachingReviewWriteOptions,
): TeachingReviewWrite {
  const context = reviewContext(cardId, options)
  if (!context.ok) return { ok: false, reason: context.reason }
  const blocked = precheckReviewCommand('rate', context.state, cardId, options, now)
  if (blocked) return { ok: false, reason: blocked }
  const roundKey = options.expectedRound
  const result = commitTeachingRecord(record => {
    const state = record.reviewCards[cardId]
    if (!state || teachingRoundKey(cardId, state.card.due) !== roundKey) return null
    if (!state.round || state.round.roundKey !== roundKey) return null
    if (state.lastRating?.roundKey === roundKey) return null
    if (Date.parse(state.card.due) > now.getTime()) return null
    return {
      ...record,
      reviewCards: {
        ...record.reviewCards,
        [cardId]: {
          ...state,
          card: reviewCard(state.card, rating, now),
          lastRating: { rating, at: now.toISOString(), roundKey },
          round: undefined,
          pendingHint: undefined,
        },
      },
    }
  }, commitOptions(options, context))
  if (!result.ok) {
    return { ok: false, reason: reviewFailure('rate', result, cardId, options) }
  }
  const state = result.record.reviewCards[cardId]
  if (!state) return { ok: false, reason: 'not_found' }
  if (result.record.revision === context.record.revision) {
    return { ok: false, reason: afterReviewWrite('rate', state, cardId, options.expectedRound) }
  }
  return { ok: true, record: result.record, state }
}

interface ReviewContext { ok: true; record: TeachingRecord; state: TeachingReviewState }

function reviewContext(
  cardId: string,
  options: TeachingReviewWriteOptions,
): ReviewContext | { ok: false; reason: 'not_found' | 'unreadable' | 'workspace_changed' } {
  if (options.workspaceId !== undefined && options.workspaceId !== getWorkspaceId()) {
    return { ok: false, reason: 'workspace_changed' }
  }
  const read = readTeachingRecord(options.workspaceId)
  if (read.status === 'unreadable') return { ok: false, reason: 'unreadable' }
  const state = read.status === 'ready' ? read.record.reviewCards[cardId] : undefined
  if (read.status !== 'ready' || !state) return { ok: false, reason: 'not_found' }
  return { ok: true, record: read.record, state }
}

function precheckReviewCommand(
  kind: ReviewCommandKind,
  state: TeachingReviewState,
  cardId: string,
  options: TeachingReviewWriteOptions,
  now: Date,
): TeachingReviewFailureReason | null {
  const liveRound = teachingRoundKey(cardId, state.card.due)
  if (liveRound !== options.expectedRound) {
    return state.lastRating?.roundKey === options.expectedRound ? 'already_rated' : 'round_changed'
  }
  if (state.lastRating?.roundKey === options.expectedRound) return 'already_rated'
  if (Date.parse(state.card.due) > now.getTime()) return 'not_due'
  if (kind === 'rate') {
    if (!state.round) return 'no_answer'
    if (state.round.roundKey !== options.expectedRound) return 'round_changed'
  } else if (state.round) {
    return 'already_saved'
  }
  return null
}

function commitOptions(
  options: TeachingReviewWriteOptions,
  context: ReviewContext,
): { workspaceId?: string; expectedRevision: number } {
  return {
    workspaceId: options.workspaceId,
    expectedRevision: options.expectedRevision ?? context.record.revision,
  }
}

function reviewFailure(
  kind: ReviewCommandKind,
  result: Extract<TeachingWriteResult, { ok: false }>,
  cardId: string,
  options: TeachingReviewWriteOptions,
): TeachingReviewFailureReason {
  if (result.reason === 'conflict') {
    const reread = readTeachingRecord(options.workspaceId)
    if (reread.status === 'unreadable') return 'unreadable'
    const live = reread.status === 'ready' ? reread.record.reviewCards[cardId] : undefined
    return afterReviewWrite(kind, live, cardId, options.expectedRound)
  }
  return result.reason
}

function afterReviewWrite(
  kind: ReviewCommandKind,
  state: TeachingReviewState | undefined,
  cardId: string,
  expectedRound: string,
): TeachingReviewFailureReason {
  if (!state) return 'not_found'
  const liveRound = teachingRoundKey(cardId, state.card.due)
  if (liveRound !== expectedRound) {
    return state.lastRating?.roundKey === expectedRound ? 'already_rated' : 'round_changed'
  }
  if (state.lastRating?.roundKey === expectedRound) return 'already_rated'
  if (state.round) return kind === 'rate' ? 'conflict' : 'already_saved'
  return kind === 'rate' ? 'no_answer' : 'conflict'
}

export function teachingRoundKey(cardId: string, due: string): string {
  return `${cardId}@${due}`
}

function isTeachingHints(value: unknown): value is Record<string, 1 | 2> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.values(value as Record<string, unknown>).every(level => level === 1 || level === 2)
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
  if (lesson.hintsByStep !== undefined && !isTeachingHints(lesson.hintsByStep)) return null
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
  const state = value as Record<string, unknown>
  const lessonId = state.lessonId
  const relationId = state.relationId
  const variantId = state.variantId
  const card = state.card
  if (typeof lessonId !== 'string' || typeof relationId !== 'string'
    || typeof variantId !== 'string' || !isReviewCard(card)) return null

  // Older writers may serialize an absent sub-object as null; treat those as
  // absent instead of crashing, while any other wrong shape stays unreadable.
  const rawRound = state.round
  let round: TeachingReviewRound | undefined = undefined
  if (rawRound === null) {
    round = undefined
  } else if (rawRound !== undefined) {
    if (!rawRound || typeof rawRound !== 'object' || Array.isArray(rawRound)) return null
    const candidate = rawRound as Record<string, unknown>
    const roundKey = candidate.roundKey
    const at = candidate.at
    const hintLevel = candidate.hintLevel
    const answer = candidate.answer
    if (typeof roundKey !== 'string' || typeof at !== 'string'
      || !Number.isFinite(Date.parse(at))) return null
    if (hintLevel !== 0 && hintLevel !== 1 && hintLevel !== 2) return null
    if (!isTeachingAnswerValue(answer)) return null
    round = { roundKey, answer, at, hintLevel }
  }

  const rawRating = state.lastRating
  let lastRating: TeachingReviewState['lastRating'] = undefined
  if (rawRating === null) {
    lastRating = undefined
  } else if (rawRating !== undefined) {
    if (!rawRating || typeof rawRating !== 'object' || Array.isArray(rawRating)) return null
    const candidate = rawRating as Record<string, unknown>
    const rating = candidate.rating
    const at = candidate.at
    const roundKey = candidate.roundKey
    if (rating !== 1 && rating !== 2 && rating !== 3 && rating !== 4) return null
    if (typeof at !== 'string' || !Number.isFinite(Date.parse(at)) || typeof roundKey !== 'string') return null
    lastRating = { rating, at, roundKey }
  }

  const rawPendingHint = state.pendingHint
  let pendingHint: TeachingReviewPendingHint | undefined = undefined
  if (rawPendingHint === null) {
    pendingHint = undefined
  } else if (rawPendingHint !== undefined) {
    if (!rawPendingHint || typeof rawPendingHint !== 'object' || Array.isArray(rawPendingHint)) return null
    const candidate = rawPendingHint as Record<string, unknown>
    const roundKey = candidate.roundKey
    const hintLevel = candidate.hintLevel
    const at = candidate.at
    if (typeof roundKey !== 'string' || typeof at !== 'string'
      || !Number.isFinite(Date.parse(at))) return null
    if (hintLevel !== 1 && hintLevel !== 2) return null
    pendingHint = { roundKey, hintLevel, at }
  }

  return {
    ...(value as TeachingReviewState),
    lessonId,
    relationId,
    variantId,
    card,
    round,
    lastRating,
    pendingHint,
  }
}
