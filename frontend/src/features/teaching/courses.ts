import type { TeachingAttemptKind, TeachingLessonProgress, TeachingRecord } from '@/services/teachingSession'

export interface TeachingStepDefinition {
  id: string
  title: string
  kind: TeachingAttemptKind
  prompt: string
  /**
   * Two fixed levels: first point at the quantity, then state the rule.
   * A second-level hint may reveal the rule the attempt is checking, so the
   * attempt that uses it must be recorded as `revealed`, not unassisted.
   */
  hints: readonly [string, string]
}

export interface TeachingReviewDefinition {
  relationId: string
  variantId: string
  title: string
}

export interface TeachingLessonDefinition {
  id: string
  title: string
  summary: string
  contentVersion: number
  steps: readonly TeachingStepDefinition[]
  review?: TeachingReviewDefinition
}

const BFS_FOUNDATIONS: TeachingLessonDefinition = {
  id: 'bfs-foundations',
  title: '一层一层地找最近',
  summary: '先预测哪些格子能在恰好两步到达，再沿队列逐层走一遍迷宫，最后用迁移题和反例题检查理解边界。',
  contentVersion: 2,
  steps: [
    {
      id: 'maze-predict',
      title: '先预测',
      kind: 'prediction',
      prompt: '从起点出发，最少恰好走两步才能到的格子有哪些？先不要运行，直接选择。',
      hints: ['先看起点一步能到哪些格子。', '第二步只能从第一步到达的格子继续，不能穿过墙。'],
    },
    {
      id: 'maze-trace',
      title: '沿队列走一遍',
      kind: 'experiment',
      prompt: '用步进控件沿队列观察。每一步只看当前格子、队列顺序和这一层新发现的节点。',
      hints: ['队列里越靠前的格子，层数越小。', '每个格子第一次被发现时就确定距离，之后再遇到不会改。'],
    },
    {
      id: 'word-transfer',
      title: '迁移：单词变换',
      kind: 'transfer',
      prompt: '只用 hit → cog：每次改一个字母，且中间词必须来自词表。最少改几次？给出完整路线。',
      hints: ['把每个词看成一个状态，改一个字母看成一条边。', '相邻两个词恰好相差一个字母才能连边。'],
    },
    {
      id: 'weighted-boundary',
      title: '反例：步数不等于代价',
      kind: 'boundary',
      prompt: '有向边 A→B(10)、A→C(1)、C→B(1)。分别回答最少边数和最低总代价，并判断两个目标何时等价。',
      hints: ['先把两条路线分别数边数、加代价。', 'BFS 只保证按层数最少；只有所有正边权相同时，它才顺带给出最低代价。'],
    },
    {
      id: 'recap',
      title: '收束',
      kind: 'recall',
      prompt: '用自己的话回看：队列顺序、层数、第一次发现即确定距离，以及带权反例的边界。',
      hints: ['先说出队列为什么让浅层先处理。', '再举一个 BFS 不能直接比较总代价的例子。'],
    },
  ],
  review: {
    relationId: 'bfs-equal-cost-shortest-path',
    variantId: 'weighted-sxt',
    title: '换一张带权图再判断一次',
  },
}

const ROUND_ROBIN: TeachingLessonDefinition = {
  id: 'round-robin',
  title: '时间片轮转：谁先被响应',
  summary: '输入进程的到达时间和运行时间，比较两个时间片下的片段、首次响应和切换次数。',
  contentVersion: 1,
  steps: [
    {
      id: 'rr-predict',
      title: '先猜',
      kind: 'prediction',
      prompt: '在 A(0,5)、B(1,3)、C(2,1) 上使用时间片 2。先猜：谁在时刻 0 开始运行？切换次数是多少？',
      hints: ['到达时间为 0 的进程最先进入就绪队列。', '每次切换都发生在连续两段由不同进程占用 CPU 的位置。'],
    },
    {
      id: 'rr-experiment',
      title: '运行对比',
      kind: 'experiment',
      prompt: '分别用时间片 2 和 4 运行，比较片段、首次响应和切换次数。切换成本记为 0。',
      hints: ['时间片越短，就绪队列里的旧进程越早重新获得 CPU。', '空闲片段不计入切换次数。'],
    },
    {
      id: 'rr-recap',
      title: '收束',
      kind: 'recall',
      prompt: '回看：首次响应是第一次运行时刻减去到达时刻，不是完成时间。',
      hints: ['先找每个进程第一次占用 CPU 的时刻。', '再减去它的到达时间。'],
    },
  ],
  review: {
    relationId: 'round-robin-quantum',
    variantId: 'quantum-3',
    title: '换一个时间片再算一次',
  },
}

export const TEACHING_LESSONS: readonly TeachingLessonDefinition[] = [BFS_FOUNDATIONS, ROUND_ROBIN]

export const FIRST_TEACHING_LESSON_ID = BFS_FOUNDATIONS.id

export function findTeachingLesson(lessonId: string | undefined): TeachingLessonDefinition | null {
  return TEACHING_LESSONS.find(lesson => lesson.id === lessonId) ?? null
}

export function nextLessonFor(record: TeachingRecord | null): TeachingLessonDefinition | null {
  for (const lesson of TEACHING_LESSONS) {
    const progress = record?.lessons[lesson.id]
    if (!progress) return lesson
    if (!normalizeLessonProgress(lesson.id, progress)?.completed) return lesson
  }
  return null
}

export function stepIndex(lesson: TeachingLessonDefinition, stepId: string): number {
  return Math.max(0, lesson.steps.findIndex(step => step.id === stepId))
}

/**
 * P1 shipped a single-step `intro`; completed intro learners continue at the
 * trace step and keep their prediction evidence without the course counting as
 * complete. Unknown versions replay from the first valid step.
 */
export function resumeStepFor(lessonId: string, contentVersion: number, stepId: string, status: string): string {
  const lesson = findTeachingLesson(lessonId)
  if (!lesson) return stepId
  if (contentVersion !== lesson.contentVersion) {
    // Explicit P1 mapping: finished single-step intro learners continue at the
    // trace step; an unfinished intro continues at the prediction step.
    if (lessonId === 'bfs-foundations' && contentVersion === 1) {
      return status === 'completed' ? 'maze-trace' : 'maze-predict'
    }
    return lesson.steps[0].id
  }
  if (status === 'completed') return lesson.steps[lesson.steps.length - 1].id
  return lesson.steps.some(step => step.id === stepId) ? stepId : lesson.steps[0].id
}

export interface NormalizedLessonProgress {
  lesson: TeachingLessonDefinition
  stepId: string
  completed: boolean
  /** Saved progress belongs to an older content version. */
  migrated: boolean
}

/**
 * Single source for resuming and deciding completion: unknown lessons are
 * ignored, older versions resume explicitly and never count as current
 * completion (including a completed P1 single-step intro).
 */
export function normalizeLessonProgress(
  lessonId: string,
  progress: TeachingLessonProgress,
): NormalizedLessonProgress | null {
  const lesson = findTeachingLesson(lessonId)
  if (!lesson) return null
  const migrated = progress.contentVersion !== lesson.contentVersion
  return {
    lesson,
    stepId: resumeStepFor(lessonId, progress.contentVersion, progress.stepId, progress.status),
    completed: !migrated && progress.status === 'completed',
    migrated,
  }
}
