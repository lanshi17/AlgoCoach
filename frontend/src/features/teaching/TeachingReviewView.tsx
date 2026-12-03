import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Check, Lightbulb } from 'lucide-react'
import Button from '@/components/Common/Button'
import PageShell from '@/components/Common/PageShell'
import { REVIEW_RATING_OPTIONS, type ReviewRating } from '@/services/deepTutorScheduler'
import { getWorkspaceId } from '@/services/deepTutorCapabilities'
import {
  rateTeachingReview, readTeachingRecord, saveTeachingReviewAnswer, saveTeachingReviewHint, teachingRoundKey,
  type TeachingAnswerValue, type TeachingReadResult, type TeachingReviewFailureReason, type TeachingReviewState,
} from '@/services/teachingSession'
import type { TeachingLessonDefinition } from '@/features/teaching/courses'
import { RoundRobinTimeline, WeightedDiagram } from '@/features/teaching/Figures'
import { runRoundRobin, FIXTURE_PROCESSES } from '@/features/teaching/roundRobin'

const SXT_NODES = [
  { id: 'S', x: 38, y: 110 }, { id: 'T', x: 260, y: 44 }, { id: 'X', x: 260, y: 186 },
]
const SXT_EDGES = [
  { from: 'S', to: 'T', cost: 5, labelX: 150, labelY: 66 },
  { from: 'S', to: 'X', cost: 1, labelX: 142, labelY: 156 },
  { from: 'X', to: 'T', cost: 1, labelX: 282, labelY: 128 },
]

interface ReviewForm {
  minEdges: string
  minCost: string
  equivalence: '' | 'positive' | 'any' | 'negative'
  switches: string
  lastProcess: string
}

interface ReviewState {
  read: TeachingReadResult
  form: ReviewForm
  hintLevel: 0 | 1 | 2
  saved: boolean
  revision: number
  expectedRound: string | null
}

const EMPTY_FORM: ReviewForm = { minEdges: '', minCost: '', equivalence: '', switches: '', lastProcess: '' }

export default function TeachingReviewView({ lesson, cardId }: { lesson: TeachingLessonDefinition; cardId: string }) {
  const navigate = useNavigate()
  const [workspace] = useState(() => getWorkspaceId())
  const [now] = useState(() => new Date())
  const [initial] = useState(() => loadReviewState(cardId, workspace))
  const [read, setRead] = useState<TeachingReadResult>(initial.read)
  const [form, setForm] = useState<ReviewForm>(initial.form)
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(initial.hintLevel)
  const [saved, setSaved] = useState(initial.saved)
  const [revision, setRevision] = useState(initial.revision)
  const [error, setError] = useState('')
  const [rated, setRated] = useState('')
  const expectedRound = initial.expectedRound

  const record = read.status === 'ready' ? read.record : null
  const card = record?.reviewCards[cardId]
  const due = card ? Date.parse(card.card.due) <= now.getTime() : false
  const alreadyRated = Boolean(card?.lastRating)

  if (read.status === 'unreadable') {
    return <ReviewShell title="本机进度无法读取">
      <p>教学记录损坏、来自未知的未来版本，或当前结构不可恢复。原值已保留，没有创建或覆盖任何记录。</p>
    </ReviewShell>
  }
  if (!card) {
    return <ReviewShell title="找不到这张复习卡">
      <p>卡 ID <code className="rounded bg-surface-muted px-1 py-0.5">{cardId}</code> 不存在于当前工作区；不会临时创建记录。</p>
    </ReviewShell>
  }
  if (card.lessonId !== lesson.id) {
    return <ReviewShell title="复习卡不属于这门课">
      <p>这张卡属于课程 {card.lessonId}，当前打开的是 {lesson.id}。</p>
    </ReviewShell>
  }
  if (!lesson.review || card.relationId !== lesson.review.relationId || card.variantId !== lesson.review.variantId) {
    return <ReviewShell title="复习卡与当前课程不匹配">
      <p>这张卡的变式不属于当前课程定义；不会写入或推进本轮复习。</p>
    </ReviewShell>
  }
  if (!due) {
    return <ReviewShell title={alreadyRated ? '这一轮已经评分' : '这张卡还没到期'}>
      <p>{alreadyRated ? '复习计划已经推进，本次不会重复计入。' : `下次到期时间：${formatDate(card.card.due)}。`}</p>
      {rated && <p role="status" className="mt-3 inline-flex items-center gap-1.5 text-meta text-success"><Check size={14} />{rated}</p>}
    </ReviewShell>
  }

  const relationId = card.relationId
  const knownRelation = relationId === 'bfs-equal-cost-shortest-path' || relationId === 'round-robin-quantum'

  const submitAnswer = () => {
    if (!expectedRound) return
    const answer = answerFor(relationId, form)
    if (!answer) {
      setError('先把结构化答案填完整，再提交。')
      return
    }
    const result = saveTeachingReviewAnswer(cardId, answer, hintLevel, new Date(), {
      workspaceId: workspace,
      expectedRound,
      expectedRevision: revision,
    })
    if (!result.ok) {
      setError(reviewFailureText(result.reason))
      return
    }
    setRead({ status: 'ready', record: result.record })
    setRevision(result.record.revision)
    setSaved(true)
    setError('')
  }

  const saveHint = (level: 1 | 2) => {
    if (level <= hintLevel) return
    setHintLevel(level)
    if (!expectedRound) return
    const result = saveTeachingReviewHint(cardId, level, new Date(), {
      workspaceId: workspace,
      expectedRound,
      expectedRevision: revision,
    })
    if (!result.ok) {
      setError(reviewFailureText(result.reason))
      return
    }
    setRead({ status: 'ready', record: result.record })
    setRevision(result.record.revision)
    setError('')
  }

  const rate = (rating: ReviewRating) => {
    if (!expectedRound) return
    const result = rateTeachingReview(cardId, rating, new Date(), {
      workspaceId: workspace,
      expectedRound,
      expectedRevision: revision,
    })
    if (!result.ok) {
      setError(reviewFailureText(result.reason))
      return
    }
    setRead({ status: 'ready', record: result.record })
    setRevision(result.record.revision)
    setRated(`已记录自评，下次到期：${formatDate(result.state.card.due)}。`)
    setError('')
  }

  return (
    <PageShell title="到期回想" icon={<Lightbulb size={18} />} width="narrow"
      actions={<Link to="/home" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-meta text-text-secondary hover:bg-surface-muted hover:text-text-primary"><ArrowLeft size={14} />返回首页</Link>}>
      <section className="teach-section p-5 sm:p-6">
        <p className="text-label font-medium uppercase tracking-[0.12em] text-teach-ink-3">{lesson.title}</p>
        <h2 className="teach-section-title mt-2">{lesson.review?.title ?? '换一个条件再判断一次'}</h2>
        <p className="mt-2 text-[13px] leading-5 text-teach-ink-2">先作答；答题不等于已评分。看过反馈后，再用自评安排下次复习。</p>

        {knownRelation && <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={saved} onClick={() => saveHint(1)} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-teach-outline px-3 text-meta text-teach-ink-2 transition-colors hover:border-teach-ink-3 hover:text-teach-ink disabled:cursor-not-allowed disabled:opacity-40 md:h-9"><Lightbulb size={13} />提示 1</button>
            {hintLevel >= 1 && <button type="button" disabled={saved} onClick={() => saveHint(2)} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-teach-outline px-3 text-meta text-teach-ink-2 transition-colors hover:border-teach-ink-3 hover:text-teach-ink disabled:cursor-not-allowed disabled:opacity-40 md:h-9"><Lightbulb size={13} />提示 2</button>}
          </div>
          {hintLevel >= 1 && <p className="mt-2 text-meta leading-5 text-text-secondary">提示 1：{relationId === 'round-robin-quantum' ? '先找每个进程第一次占用 CPU 的时刻。' : '把直达和绕行分别数边数、加代价。'}</p>}
          {hintLevel >= 2 && <p className="mt-1 text-meta leading-5 text-text-secondary">提示 2：{relationId === 'round-robin-quantum' ? '时间片 3 的片段是 A[0,3)、B[3,6)、C[6,7)、A[7,9)。' : 'S→T 一条边、代价 5；S→X→T 两条边、代价 2。'}</p>}
          {hintLevel > 0 && <p className="mt-1 text-[11px] text-text-muted">这一轮会记为「有提示」，不会当作无提示证据。</p>}
        </>}

        <fieldset disabled={saved} className="mt-4 min-w-0 border-0 p-0">
          {relationId === 'bfs-equal-cost-shortest-path' ? (
            <div className="grid gap-4 sm:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
              <WeightedDiagram nodes={SXT_NODES} edges={SXT_EDGES} label="有向图：S 到 T 直达代价 5；S 到 X 代价 1，X 到 T 代价 1。" />
              <BfsReviewForm form={form} invalid={Boolean(error)} onForm={next => setForm(current => ({ ...current, ...next }))} />
            </div>
          ) : relationId === 'round-robin-quantum' ? (
            <div className="space-y-3">
              <p className="text-meta leading-5 text-text-secondary">夹具：A(0,5)、B(1,3)、C(2,1)。使用时间片 3。</p>
              <RoundRobinReviewForm form={form} invalid={Boolean(error)} onForm={next => setForm(current => ({ ...current, ...next }))} />
            </div>
          ) : (
            <p role="alert" className="rounded-card border border-warning/40 bg-surface-soft px-3 py-2 text-meta text-text-secondary">
              未知复习变体：不会创建或覆盖记录，请返回首页。
            </p>
          )}
        </fieldset>

        {!saved && knownRelation && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={submitAnswer}>提交答案</Button>
            <Button onClick={() => navigate('/home')}>跳过这次，不改计划</Button>
          </div>
        )}

        {saved && knownRelation && (
          <ReviewFeedback relationId={relationId} form={form} />
        )}

        {saved && !rated && knownRelation && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="text-meta font-medium text-text-primary">刚才回想得怎么样？</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {REVIEW_RATING_OPTIONS.map(option => (
                <button key={option.value} type="button" onClick={() => rate(option.value)}
                  className="inline-flex min-h-11 items-center rounded-full border border-teach-outline px-3.5 text-[13px] text-teach-ink-2 transition-colors hover:border-teach-ink-3 hover:text-teach-ink md:min-h-9">
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {rated && <p role="status" className="mt-3 inline-flex items-center gap-1.5 text-meta text-success"><Check size={14} />{rated}</p>}
        {error && <p id="review-error" role="alert" className="mt-3 text-meta text-teach-danger">{error}</p>}
        <p className="mt-3 text-[11px] text-text-muted">答题和自评是两件事：跳过不会改变到期计划，重复评分不会重复推进。</p>
      </section>
    </PageShell>
  )
}

function ReviewShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PageShell title={title} icon={<AlertCircle size={18} />} width="narrow">
      <div className="teach-surface p-6 text-[13px] leading-5 text-teach-ink-2">
        {children}
        <Link to="/home" className="teach-link mt-3 inline-flex items-center gap-1.5 text-body font-medium"><ArrowLeft size={15} />返回学习首页</Link>
      </div>
    </PageShell>
  )
}

function BfsReviewForm({ form, invalid, onForm }: { form: ReviewForm; invalid: boolean; onForm: (patch: Partial<ReviewForm>) => void }) {
  const invalidProps = {
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? 'review-error' : undefined,
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <label className="text-meta text-text-secondary">最少边数
          <input inputMode="numeric" value={form.minEdges} onChange={event => onForm({ minEdges: event.target.value })}
            {...invalidProps}
            className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
        </label>
        <label className="text-meta text-text-secondary">最低总代价
          <input inputMode="numeric" value={form.minCost} onChange={event => onForm({ minCost: event.target.value })}
            {...invalidProps}
            className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
        </label>
      </div>
      <label className="block text-meta text-text-secondary">两个目标何时等价？
        <select value={form.equivalence} onChange={event => onForm({ equivalence: event.target.value as ReviewForm['equivalence'] })}
          {...invalidProps}
          className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent">
          <option value="">请选择</option>
          <option value="positive">所有边权相同且为正时</option>
          <option value="any">任何时候</option>
          <option value="negative">只有存在负权时</option>
        </select>
      </label>
    </div>
  )
}

function RoundRobinReviewForm({ form, invalid, onForm }: { form: ReviewForm; invalid: boolean; onForm: (patch: Partial<ReviewForm>) => void }) {
  const invalidProps = {
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? 'review-error' : undefined,
  }
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-meta text-text-secondary">切换次数
        <input inputMode="numeric" value={form.switches} onChange={event => onForm({ switches: event.target.value })}
          {...invalidProps}
          className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
      </label>
      <label className="text-meta text-text-secondary">首次响应最晚的进程
        <select value={form.lastProcess} onChange={event => onForm({ lastProcess: event.target.value })}
          {...invalidProps}
          className="ml-2 h-9 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent">
          <option value="">请选择</option>
          {FIXTURE_PROCESSES.map(process => <option key={process.id} value={process.id}>{process.id}</option>)}
        </select>
      </label>
    </div>
  )
}

function ReviewFeedback({ relationId, form }: { relationId: string; form: ReviewForm }) {
  const review = reviewFeedback(relationId, answerFor(relationId, form))
  const run = relationId === 'round-robin-quantum' ? runRoundRobin(FIXTURE_PROCESSES, 3) : null
  return (
    <div className="mt-4 space-y-3">
      <p role="status" className={`rounded-teach-card border bg-teach-surface px-3 py-2 text-[13px] leading-5 ${review.ok ? 'border-teach-success/40' : 'border-warning/50'} text-teach-ink-2`}>{review.text}</p>
      {run && <RoundRobinTimeline run={run} title="时间片 3" />}
    </div>
  )
}

function answerFor(relationId: string | undefined, form: ReviewForm): TeachingAnswerValue | null {
  if (relationId === 'bfs-equal-cost-shortest-path') {
    const minEdges = Number(form.minEdges)
    const minCost = Number(form.minCost)
    if (!Number.isInteger(minEdges) || !Number.isInteger(minCost) || !form.equivalence) return null
    return { minEdges, minCost, equivalence: form.equivalence }
  }
  if (relationId === 'round-robin-quantum') {
    const switches = Number(form.switches)
    if (!Number.isInteger(switches) || !form.lastProcess) return null
    return { switches, lastProcess: form.lastProcess }
  }
  return null
}

function reviewFeedback(relationId: string, answer: TeachingAnswerValue | null): { ok: boolean; text: string } {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return { ok: false, text: '答案还没填完整。' }
  if (relationId === 'bfs-equal-cost-shortest-path') {
    const minEdges = Number(answer.minEdges)
    const minCost = Number(answer.minCost)
    const equivalence = answer.equivalence
    if (minEdges !== 1) return { ok: false, text: '最少边数是 1：S→T 直达只有一条边。' }
    if (minCost !== 2) return { ok: false, text: '总代价要相加：直达代价 5；绕行 S→X→T 代价 1+1=2，最低总代价是 2。' }
    if (equivalence !== 'positive') return { ok: false, text: '两个目标只在所有边权相同且为正时等价；这里直达边权 5、绕行边权 1，已经不等价。' }
    return { ok: true, text: '正确：最少 1 条边，最低总代价 2。最少边数不保证最低代价。' }
  }
  if (relationId === 'round-robin-quantum') {
    const switches = Number(answer.switches)
    if (switches !== 3) return { ok: false, text: '时间片 3 的片段是 A[0,3)、B[3,6)、C[6,7)、A[7,9)；连续不同进程的边界有 3 次。' }
    if (answer.lastProcess !== 'C') return { ok: false, text: '首次响应：A=0、B=2、C=4；最晚的是 C。首次响应是第一次运行时刻减到达时刻。' }
    return { ok: true, text: '正确：切换 3 次，首次响应最晚的是 C（4）。' }
  }
  return { ok: false, text: '未知复习变体。' }
}

function loadReviewState(cardId: string, workspaceId: string): ReviewState {
  const read = readTeachingRecord(workspaceId)
  const card: TeachingReviewState | undefined = read.status === 'ready' ? read.record.reviewCards[cardId] : undefined
  const expectedRound = card ? teachingRoundKey(cardId, card.card.due) : null
  const round = card?.round && card.round.roundKey === expectedRound ? card.round : undefined
  const pendingHint = card?.pendingHint && card.pendingHint.roundKey === expectedRound ? card.pendingHint : undefined
  return {
    read,
    form: restoreReviewForm(round?.answer),
    hintLevel: round?.hintLevel ?? pendingHint?.hintLevel ?? 0,
    saved: Boolean(round),
    revision: read.status === 'ready' ? read.record.revision : 0,
    expectedRound,
  }
}

function reviewFailureText(reason: TeachingReviewFailureReason): string {
  switch (reason) {
    case 'workspace_changed':
      return '当前学习空间已切换，本次不会写入；请返回首页后重新打开。'
    case 'conflict':
      return '另一个标签页已更新本机进度。请重新载入后再操作。'
    case 'round_changed':
      return '这一轮已经变化（可能已在另一页评分）。本次不会写入新的一轮。'
    case 'already_saved':
      return '这一轮已有保存的答案，本次不会覆盖。'
    case 'already_rated':
      return '这一轮已经评分，不会重复推进。'
    case 'no_answer':
      return '还没有保存的答案，不能评分。'
    case 'not_due':
      return '这张卡已经不在到期队列里。'
    case 'unreadable':
      return '本机进度现在无法读取，本次不会覆盖原值。'
    case 'storage':
      return '未保存，请重试。'
    case 'not_found':
      return '找不到这张复习卡。'
  }
}

function restoreReviewForm(answer: TeachingAnswerValue | undefined): ReviewForm {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return { ...EMPTY_FORM }
  const value = (key: string) => {
    const field = answer[key]
    return typeof field === 'string' || typeof field === 'number' ? String(field) : ''
  }
  const equivalence = value('equivalence')
  return {
    minEdges: value('minEdges'),
    minCost: value('minCost'),
    equivalence: equivalence === 'positive' || equivalence === 'any' || equivalence === 'negative' ? equivalence : '',
    switches: value('switches'),
    lastProcess: value('lastProcess'),
  }
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : iso
}
