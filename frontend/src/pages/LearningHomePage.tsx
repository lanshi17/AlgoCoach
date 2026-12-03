import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, BookOpen, Code2, History, RotateCcw, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import PageShell from '@/components/Common/PageShell'
import LearningNextAction from '@/components/Teaching/LearningNextAction'
import LearningProgressSummary from '@/components/Teaching/LearningProgressSummary'
import QuickEntryGrid, { type QuickEntry } from '@/components/Teaching/QuickEntryGrid'
import ReviewDueCard, { type ReviewDueItem } from '@/components/Teaching/ReviewDueCard'
import { useAppStore } from '@/stores/useAppStore'
import {
  buildLearningActionInput, selectLearningAction, type LearningAction,
} from '@/services/teachingHome'
import { subscribeTeachingStorage } from '@/services/teachingSession'
import { findTeachingLesson, stepIndex } from '@/features/teaching/courses'

const ACTION_LABEL: Record<LearningAction['kind'], string> = {
  focus: '专注进行中',
  'resume-lesson': '继续课程',
  'resume-guided': '继续引导',
  'continue-problem': '继续当前题',
  'due-review': '到期复习',
  'short-practice': '三分钟入门',
  'start-lesson': '下一课',
  'coding-practice': '编码练习',
}

export default function LearningHomePage() {
  const navigate = useNavigate()
  const mode = useAppStore(state => state.mode)
  const [input, setInput] = useState(() => buildLearningActionInput(new Date()))

  const refresh = useCallback(() => setInput(buildLearningActionInput(new Date())), [])
  useEffect(() => {
    const unsubscribeTeaching = subscribeTeachingStorage(refresh)
    // Review notes and the guided session keep their own owners; a storage
    // event (another tab) only asks this presentation layer to re-read.
    const onStorage = () => refresh()
    window.addEventListener('storage', onStorage)
    return () => {
      unsubscribeTeaching()
      window.removeEventListener('storage', onStorage)
    }
  }, [refresh])

  const action = selectLearningAction(input)
  const focusing = mode === 'FOCUS'
  const dueCount = input.dueNotes.length + input.dueCards.length
  const lesson = action.lessonId ? findTeachingLesson(action.lessonId) : null
  const stepPosition = lesson && action.stepId ? stepIndex(lesson, action.stepId) : null

  useEffect(() => { refresh() }, [mode, refresh])

  const openAction = (target: LearningAction) => {
    switch (target.kind) {
      case 'focus':
      case 'continue-problem':
        navigate('/workspace', { state: { openPanel: 'editor' } })
        return
      case 'resume-lesson':
      case 'short-practice':
      case 'start-lesson':
        if (target.lessonId) navigate(`/learning/lesson/${encodeURIComponent(target.lessonId)}`)
        return
      case 'resume-guided':
        navigate('/learning/guided')
        return
      case 'due-review':
        if (target.source === 'note' && target.problemKey) {
          navigate('/learning/dashboard', { state: { openReviewId: target.problemKey } })
        } else if (target.lessonId && target.cardId) {
          navigate(`/learning/lesson/${encodeURIComponent(target.lessonId)}?review=${encodeURIComponent(target.cardId)}`)
        }
        return
      case 'coding-practice':
        navigate('/workspace', { state: { openPanel: 'problem' } })
    }
  }

  const openDueItem = (id: string) => {
    if (id.startsWith('note:')) {
      navigate('/learning/dashboard', { state: { openReviewId: id.slice('note:'.length) } })
      return
    }
    const card = input.dueCards.find(item => `card:${item.cardId}` === id)
    if (card) {
      navigate(`/learning/lesson/${encodeURIComponent(card.lessonId)}?review=${encodeURIComponent(card.cardId)}`)
    }
  }

  const dueItems: ReviewDueItem[] = [
    ...input.dueNotes.map(note => ({
      id: `note:${note.problemId}`,
      kindLabel: '练习笔记',
      title: note.title,
      due: note.due,
      dueNow: true,
    })),
    ...input.dueCards.map(card => ({
      id: `card:${card.cardId}`,
      kindLabel: '课程关系卡',
      title: findTeachingLesson(card.lessonId)?.title ?? '课程关系复习',
      due: card.due,
      dueNow: true,
    })),
  ]

  const quickEntries: QuickEntry[] = [
    {
      id: 'problem',
      icon: <Code2 size={16} />,
      title: '直接选题',
      description: focusing ? '专注中不打开题库；先回到编辑器完成当前题。' : '打开题库，选一道新题开始编码练习。',
      actionLabel: '打开题库',
      disabled: focusing,
      onOpen: () => navigate('/workspace', { state: { openPanel: 'problem' } }),
    },
    {
      id: 'records',
      icon: <History size={16} />,
      title: '学习记录',
      description: '回看练习、复盘笔记、任务板和进度。',
      actionLabel: '查看记录',
      onOpen: () => navigate('/learning/dashboard'),
    },
    {
      id: 'guided',
      icon: <Sparkles size={16} />,
      title: input.guidedAvailable ? '继续引导式学习' : '引导式学习',
      description: focusing ? '专注中不打开 AI 引导。' : '先讲解、再作答的旧引导会话仍可继续。',
      actionLabel: input.guidedAvailable ? '继续引导' : '打开引导',
      disabled: focusing,
      onOpen: () => navigate('/learning/guided'),
    },
  ]

  return (
    <PageShell title="学习" icon={<BookOpen size={18} />}>
      <div className="space-y-4">
        <LearningNextAction
          kindLabel={ACTION_LABEL[action.kind]}
          title={action.title}
          reason={action.reason}
          meta={lesson && stepPosition !== null
            ? <span>第 {stepPosition + 1} / {lesson.steps.length} 步 · {lesson.steps[stepPosition]?.title}</span>
            : undefined}
          primaryLabel={action.kind === 'focus' ? '回到编辑器' : action.kind === 'coding-practice' ? '去选题' : '开始'}
          primaryIcon={action.kind === 'focus' ? <RotateCcw size={15} /> : action.kind === 'coding-practice' ? <Code2 size={15} /> : <ArrowRight size={15} />}
          onPrimary={() => openAction(action)}
          trailingNote={dueCount > 0 ? `另有 ${dueCount} 项到期复习，先处理最上面这一项。` : undefined}
          notice={!input.teachingReadable
            ? (
              <p role="alert" className="rounded-teach-card border border-warning/40 bg-teach-canvas px-3 py-2 text-[12px] leading-5 text-teach-ink-2">
                本机教学进度无法读取，原值已保留、不会自动重建。可以先试用课程，但这次试用不会保存。
              </p>
            )
            : undefined}
        />

        <LearningProgressSummary progress={input.progress ?? null} />
        <QuickEntryGrid entries={quickEntries} />
        <ReviewDueCard items={dueItems} onOpen={openDueItem} />

        <p className="text-[11px] leading-5 text-teach-ink-3">
          首页只选择下一步，不复制题目草稿、聊天或复习记录；原始数据仍由各自页面保存。
        </p>
      </div>
    </PageShell>
  )
}
