import { useAppStore } from '@/stores/useAppStore'
import { dueReviewEntries, readReviewEntries, reviewEntryDue } from './reviewQueue'
import {
  dueTeachingReviews, readTeachingRecord, type TeachingRecord,
} from './teachingSession'
import { peekGuidedSession } from './guidedSession'
import { findTeachingLesson, resumeStepFor, TEACHING_LESSONS } from '@/features/teaching/courses'
import { teachingReviewReason } from '@/features/teaching/relations'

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

  const unfinished = [...input.lessons]
    .filter(lesson => findTeachingLesson(lesson.lessonId) !== null)
    .sort((a, b) => {
      const left = Date.parse(a.updatedAt)
      const right = Date.parse(b.updatedAt)
      return (Number.isFinite(right) ? right : 0) - (Number.isFinite(left) ? left : 0)
        || a.lessonId.localeCompare(b.lessonId)
    })[0]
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
      const definition = findTeachingLesson(lessonId)
      if (!definition || progress.status !== 'in_progress') continue
      lessons.push({
        lessonId,
        title: definition.title,
        stepId: resumeStepFor(lessonId, progress.contentVersion, progress.stepId, progress.status),
        updatedAt: progress.updatedAt,
      })
    }
  }

  let nextLesson: { lessonId: string; title: string } | null = null
  if (record && Object.keys(record.lessons).length) {
    for (const definition of TEACHING_LESSONS) {
      const progress = record.lessons[definition.id]
      if (progress?.status === 'completed') continue
      if (progress) break
      nextLesson = { lessonId: definition.id, title: definition.title }
      break
    }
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
    introSeen: Boolean(record && Object.keys(record.lessons).length > 0),
    nextLesson,
  }
}
