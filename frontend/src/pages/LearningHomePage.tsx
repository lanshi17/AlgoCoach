import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, BookOpen, Code2, History, RotateCcw, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Button from '@/components/Common/Button'
import PageShell from '@/components/Common/PageShell'
import { useAppStore } from '@/stores/useAppStore'
import {
  buildLearningActionInput, selectLearningAction, type LearningAction,
} from '@/services/teachingHome'
import { subscribeTeachingStorage } from '@/services/teachingSession'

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

  return (
    <PageShell title="学习" icon={<BookOpen size={18} />}>
      <section className="rounded-panel border border-border bg-surface p-6 sm:p-7">
        <p className="text-label font-medium uppercase tracking-[0.12em] text-text-muted">{ACTION_LABEL[action.kind]}</p>
        <h2 className="mt-2 text-balance text-[22px] font-semibold leading-8 tracking-title text-text-primary">{action.title}</h2>
        <p className="mt-2 max-w-2xl text-body leading-6 text-text-secondary">{action.reason}</p>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => openAction(action)}>
            {action.kind === 'focus' ? <RotateCcw size={15} /> : action.kind === 'coding-practice' ? <Code2 size={15} /> : <ArrowRight size={15} />}
            {action.kind === 'focus' ? '回到编辑器' : action.kind === 'coding-practice' ? '去选题' : '开始'}
          </Button>
          {dueCount > 0 && <span className="text-meta text-text-secondary">另有 {dueCount} 项到期复习，先处理最上面这一项。</span>}
        </div>
        {!input.teachingReadable && (
          <p role="alert" className="mt-4 rounded-card border border-warning/40 bg-surface-soft px-3 py-2 text-meta leading-5 text-text-secondary">
            本机教学进度无法读取，原值已保留、不会自动重建。可以先试用课程，但这次试用不会保存。
          </p>
        )}
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-3">
        <QuickCard
          icon={<Code2 size={16} />}
          title="直接选题"
          description="打开题库，选一道新题开始编码练习。"
          disabled={focusing}
          actionLabel="打开题库"
          onClick={() => navigate('/workspace', { state: { openPanel: 'problem' } })}
        />
        <QuickCard
          icon={<History size={16} />}
          title="学习记录"
          description="回看练习、复盘笔记、任务板和进度。"
          actionLabel="查看记录"
          onClick={() => navigate('/learning/dashboard')}
        />
        <QuickCard
          icon={<Sparkles size={16} />}
          title={input.guidedAvailable ? '继续引导式学习' : '引导式学习'}
          description={focusing ? '专注中不打开 AI 引导。' : '先讲解、再作答的旧引导会话仍可继续。'}
          disabled={focusing}
          actionLabel={input.guidedAvailable ? '继续引导' : '打开引导'}
          onClick={() => navigate('/learning/guided')}
        />
      </section>

      <p className="mt-4 text-[11px] leading-5 text-text-muted">
        首页只选择下一步，不复制题目草稿、聊天或复习记录；原始数据仍由各自页面保存。
      </p>
    </PageShell>
  )
}

function QuickCard({ icon, title, description, actionLabel, disabled = false, onClick }: {
  icon: ReactNode
  title: string
  description: string
  actionLabel: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-card border border-border bg-surface p-4">
      <span className="grid h-8 w-8 place-items-center rounded-[8px] border border-border bg-surface-soft text-text-secondary">{icon}</span>
      <h3 className="mt-3 text-body font-medium text-text-primary">{title}</h3>
      <p className="mt-1 flex-1 text-meta leading-5 text-text-secondary">{description}</p>
      <Button size="sm" className="mt-3 self-start" disabled={disabled} onClick={onClick}>{actionLabel}</Button>
    </div>
  )
}
