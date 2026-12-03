import { useAppStore } from '@/stores/useAppStore'
import { dueReviewEntries, readReviewEntries, reviewEntryDue } from './reviewQueue'
import {
  dueTeachingReviews, readTeachingRecord, type TeachingRecord,
} from './teachingSession'
import { peekGuidedSession } from './guidedSession'
import { findTeachingLesson, nextLessonFor, normalizeLessonProgress, stepIndex, TEACHING_LESSONS } from '@/features/teaching/courses'
import { findTeachingRelation, teachingReviewReason } from '@/features/teaching/relations'

export interface LearningLessonCandidate {
  lessonId: string
  title: string
  stepId: string
  updatedAt: string
}

export interface LearningDueNote {
  problemId: string
  title: string
  due: string
}

export interface LearningDueCard {
  cardId: string
  lessonId: string
  relationId: string
  due: string
  reason: string
}

/** Presentation snapshot for the home progress summary; no storage of its own. */
export interface LearningProgressSnapshot {
  lessonId: string | null
  lessonTitle: string | null
  stepTitle: string | null
  stepIndex: number
  stepTotal: number
  /** Saved first/latest attempts, counted per stored record. */
  savedEvidence: number
  completedLessons: number
  totalLessons: number
  nextReview: { cardId: string; lessonId: string; title: string; due: string; dueNow: boolean } | null
}

export interface LearningProblemState {
  key: string
  title: string
  hasUserEdit: boolean
  focusSeconds: number
  completed: boolean
}

export interface LearningActionInput {
  now: Date
  focus: { active: boolean; problemKey: string | null }
  lessons: readonly LearningLessonCandidate[]
  guidedAvailable: boolean
  problem: LearningProblemState | null
  dueNotes: readonly LearningDueNote[]
  dueCards: readonly LearningDueCard[]
  teachingReadable: boolean
  introSeen: boolean
  nextLesson: { lessonId: string; title: string } | null
  /** Optional so selector tests can build the minimum input they exercise. */
  progress?: LearningProgressSnapshot | null
}

export type LearningActionKind =
  | 'focus'
  | 'resume-lesson'
  | 'resume-guided'
  | 'continue-problem'
  | 'due-review'
  | 'short-practice'
  | 'start-lesson'
  | 'coding-practice'

export interface LearningAction {
  kind: LearningActionKind
  /** Stable ID for the chosen target; pages never guess from array position. */
  id: string
  title: string
  reason: string
  lessonId?: string
  stepId?: string
  problemKey?: string
  cardId?: string
  source?: 'note' | 'lesson'
}

/**
 * Pure choice: no storage, no clock, no mode changes, no requests. The caller
 * supplies `now` and the already-validated candidates.
 */
export function selectLearningAction(input: LearningActionInput): LearningAction {
  if (input.focus.active && input.focus.problemKey) {
    return {
      kind: 'focus',
      id: `focus:${input.focus.problemKey}`,
      title: '回到专注练习',
      reason: '专注仍在进行；返回编辑不会新建专注计时段。',
      problemKey: input.focus.problemKey,
    }
  }

  const unfinished = mostRecentUnfinishedLesson(input.lessons)
  if (unfinished) {
    return {
      kind: 'resume-lesson',
      id: `lesson:${unfinished.lessonId}`,
      title: unfinished.title,
      reason: '上次停在这里，继续不会重置已保存的首答。',
      lessonId: unfinished.lessonId,
      stepId: unfinished.stepId,
    }
  }

  if (input.guidedAvailable) {
    return {
      kind: 'resume-guided',
      id: 'guided',
      title: '继续引导式学习',
      reason: '本机保存了未完成的引导会话。',
    }
  }

  if (input.problem && !input.problem.completed && (input.problem.hasUserEdit || input.problem.focusSeconds > 0)) {
    return {
      kind: 'continue-problem',
      id: `problem:${input.problem.key}`,
      title: input.problem.title,
      reason: input.problem.hasUserEdit ? '当前题已有本地草稿。' : '当前题已经累计专注时间。',
      problemKey: input.problem.key,
    }
  }

  const due = [
    ...input.dueNotes.map(note => ({
      source: 'note' as const,
      id: `note:${note.problemId}`,
      target: note.problemId,
      title: note.title,
      due: note.due,
      reason: '原练习笔记已到期，先回想。',
    })),
    ...input.dueCards.map(card => ({
      source: 'lesson' as const,
      id: `lesson-card:${card.cardId}`,
      target: card.cardId,
      lessonId: card.lessonId,
      title: findTeachingLesson(card.lessonId)?.title ?? '教学关系复习',
      due: card.due,
      reason: card.reason,
    })),
  ].sort((a, b) => Date.parse(a.due) - Date.parse(b.due)
    || (a.source === b.source ? 0 : a.source === 'note' ? -1 : 1)
    || a.id.localeCompare(b.id))[0]
  if (due) {
    return {
      kind: 'due-review',
      id: due.id,
      title: due.title,
      reason: due.reason,
      ...(due.source === 'note'
        ? { problemKey: due.target, source: 'note' }
        : { cardId: due.target, lessonId: 'lessonId' in due ? due.lessonId : undefined, source: 'lesson' }),
    }
  }

  if (!input.teachingReadable || !input.introSeen) {
    return {
      kind: 'short-practice',
      id: 'practice:bfs-foundations',
      title: '三分钟入门：预测两步能到哪',
      reason: input.teachingReadable ? '第一次来，直接从一次预测开始。' : '本机进度无法读取；可以先试用，但这次不会保存。',
      lessonId: 'bfs-foundations',
      stepId: 'maze-predict',
    }
  }

  if (input.nextLesson) {
    return {
      kind: 'start-lesson',
      id: `lesson:${input.nextLesson.lessonId}`,
      title: input.nextLesson.title,
      reason: '上一课已完成，可以开始下一课。',
      lessonId: input.nextLesson.lessonId,
    }
  }

  return {
    kind: 'coding-practice',
    id: 'coding-practice',
    title: '直接选题练习',
    reason: '内置课程已经体验过，去题库选一道新题。',
  }
}

function mostRecentUnfinishedLesson(lessons: readonly LearningLessonCandidate[]): LearningLessonCandidate | undefined {
  return lessons
    .filter(lesson => findTeachingLesson(lesson.lessonId) !== null)
    .sort((a, b) => {
      const left = Date.parse(a.updatedAt)
      const right = Date.parse(b.updatedAt)
      return (Number.isFinite(right) ? right : 0) - (Number.isFinite(left) ? left : 0)
        || a.lessonId.localeCompare(b.lessonId)
    })[0]
}

function buildLearningProgress(
  record: TeachingRecord | null,
  lessons: readonly LearningLessonCandidate[],
  now: Date,
): LearningProgressSnapshot {
  const current = mostRecentUnfinishedLesson(lessons)
  const lesson = current ? findTeachingLesson(current.lessonId) : null
  const currentStepIndex = lesson && current ? stepIndex(lesson, current.stepId) : 0
  const savedEvidence = record
    ? Object.values(record.lessons).reduce((total, progress) => total
      + Object.values(progress.attemptsByStep).reduce((count, attempts) => count + (attempts.latest ? 2 : 1), 0), 0)
    : 0
  const completedLessons = record
    ? Object.entries(record.lessons).filter(([lessonId, progress]) => normalizeLessonProgress(lessonId, progress)?.completed).length
    : 0
  const next = record
    ? Object.entries(record.reviewCards)
      .filter(([, state]) => findTeachingLesson(state.lessonId) !== null)
      .sort((a, b) => Date.parse(a[1].card.due) - Date.parse(b[1].card.due) || a[0].localeCompare(b[0]))[0]
    : undefined
  const nextReview = next
    ? {
      cardId: next[0],
      lessonId: next[1].lessonId,
      title: findTeachingRelation(next[1].relationId)?.title ?? findTeachingLesson(next[1].lessonId)?.title ?? '课程关系复习',
      due: next[1].card.due,
      dueNow: Date.parse(next[1].card.due) <= now.getTime(),
    }
    : null
  return {
    lessonId: current?.lessonId ?? null,
    lessonTitle: lesson?.title ?? null,
    stepTitle: lesson && current ? (lesson.steps[currentStepIndex]?.title ?? null) : null,
    stepIndex: currentStepIndex,
    stepTotal: lesson?.steps.length ?? 0,
    savedEvidence,
    completedLessons,
    totalLessons: TEACHING_LESSONS.length,
    nextReview,
  }
}

function learningProblemKey(problem: { platform: string; platformId: string }): string {
  return `${problem.platform}:${problem.platformId}`
}

/** Gathers the current browser facts once for the home page; the selector stays pure. */
export function buildLearningActionInput(now: Date): LearningActionInput {
  const state = useAppStore.getState()
  const read = readTeachingRecord()
  const record: TeachingRecord | null = read.status === 'ready' ? read.record : null
  const lessons: LearningLessonCandidate[] = []
  if (record) {
    for (const [lessonId, progress] of Object.entries(record.lessons)) {
      const normalized = normalizeLessonProgress(lessonId, progress)
      if (!normalized || normalized.completed) continue
      lessons.push({
        lessonId,
        title: normalized.lesson.title,
        stepId: normalized.stepId,
        updatedAt: progress.updatedAt,
      })
    }
  }

  let nextLesson: { lessonId: string; title: string } | null = null
  if (record && Object.keys(record.lessons).length) {
    const next = nextLessonFor(record)
    if (next) nextLesson = { lessonId: next.id, title: next.title }
  }

  const problem = state.activeProblem
  const problemState: LearningProblemState | null = problem ? {
    key: learningProblemKey(problem),
    title: problem.titleCn ?? problem.title,
    hasUserEdit: state.codeEdited || Boolean(state.problemDrafts[learningProblemKey(problem)]?.codeEdited),
    focusSeconds: problem && state.activeProblem
      ? state.getFocusDurationSec()
      : state.problemFocusElapsed[learningProblemKey(problem)] ?? 0,
    completed: state.lastSubmission?.status === 'ACCEPTED',
  } : null

  return {
    now,
    focus: {
      active: state.mode === 'FOCUS',
      problemKey: problem && state.mode === 'FOCUS' ? learningProblemKey(problem) : null,
    },
    lessons,
    guidedAvailable: peekGuidedSession() !== null,
    problem: problemState,
    dueNotes: dueReviewEntries(readReviewEntries(), now).map(entry => ({
      problemId: entry.problemId,
      title: entry.title ?? '原练习笔记',
      due: reviewEntryDue(entry) ?? now.toISOString(),
    })),
    dueCards: dueTeachingReviews(record, now)
      .filter(card => findTeachingLesson(card.lessonId) !== null)
      .map(card => ({
        cardId: card.cardId,
        lessonId: card.lessonId,
        relationId: card.relationId,
        due: card.due,
        reason: teachingReviewReason(record, card.lessonId),
      })),
    teachingReadable: read.status !== 'unreadable',
    introSeen: Boolean(record && Object.keys(record.lessons).some(lessonId => findTeachingLesson(lessonId) !== null)),
    nextLesson,
    progress: buildLearningProgress(record, lessons, now),
  }
}
