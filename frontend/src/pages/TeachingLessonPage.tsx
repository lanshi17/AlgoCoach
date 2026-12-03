import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlertCircle, ArrowLeft, ArrowRight, Lightbulb } from 'lucide-react'
import Button from '@/components/Common/Button'
import PageShell from '@/components/Common/PageShell'
import {
  cellsAtDistance, checkWordRoute, defaultMaze, sameCellSet, toggleWall,
  runMaze, WORD_LIST, WORD_START, WORD_TARGET, wordRouteRejectionLabel,
  weightedFacts, type Cell, type MazeInput, type MazeRun,
} from '@/features/teaching/bfsLesson'
import {
  defaultProcesses, parseProcessLines, runRoundRobin, validateProcesses,
  type RoundRobinRun,
} from '@/features/teaching/roundRobin'
import { findTeachingLesson, normalizeLessonProgress, stepIndex, type TeachingLessonDefinition, type TeachingStepDefinition } from '@/features/teaching/courses'
import { getWorkspaceId } from '@/services/deepTutorCapabilities'
import { LayerDiagram, MazeFigure, RoundRobinTimeline, WeightedDiagram } from '@/features/teaching/Figures'
import StepControls from '@/features/teaching/StepControls'
import {
  commitTeachingRecord, ensureTeachingReviewCard, readTeachingRecord,
  recordStepAttempt, type TeachingAnswerValue, type TeachingAssistance, type TeachingLessonProgress,
  type TeachingReadResult, type TeachingRecord, type TeachingStepAttempts,
} from '@/services/teachingSession'
import TeachingReviewView from '@/features/teaching/TeachingReviewView'

export default function TeachingLessonPage() {
  const { lessonId } = useParams()
  const [searchParams] = useSearchParams()
  const lesson = findTeachingLesson(lessonId)
  if (!lesson) {
    return (
      <PageShell title="课程不可用" icon={<AlertCircle size={18} />} width="narrow">
        <div className="rounded-panel border border-border bg-surface p-6">
          <h2 className="text-body font-medium text-text-primary">没有找到这门课</h2>
          <p className="mt-2 text-meta leading-5 text-text-secondary">
            课程 ID <code className="rounded bg-surface-muted px-1 py-0.5">{lessonId ?? '空'}</code> 不在内置课程里，因此没有创建任何学习记录。
          </p>
          <Link to="/home" className="mt-4 inline-flex items-center gap-1.5 text-body font-medium text-accent hover:underline">
            <ArrowLeft size={15} />返回学习首页
          </Link>
        </div>
      </PageShell>
    )
  }
  const reviewCardId = searchParams.get('review')
  if (reviewCardId) return <TeachingReviewView key={`${lesson.id}:${reviewCardId}`} lesson={lesson} cardId={reviewCardId} />
  return <LessonRunner key={lesson.id} lesson={lesson} />
}

interface RunnerState {
  read: TeachingReadResult
  progress: TeachingLessonProgress
  revision: number
}

interface LessonForm {
  prediction: string[]
  wordChanges: string
  wordRoute: string
  weightedEdges: string
  weightedCost: string
  weightedEquivalence: '' | 'positive' | 'any' | 'negative'
  rrFirst: string
  rrSwitches: string
  rrProcesses: string
  rrQuantumA: string
  rrQuantumB: string
  recap: string
}

function LessonRunner({ lesson }: { lesson: TeachingLessonDefinition }) {
  const navigate = useNavigate()
  const [workspaceId] = useState(getWorkspaceId)
  const [state, setState] = useState<RunnerState>(() => loadRunner(lesson, workspaceId))
  const [saveError, setSaveError] = useState('')
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; text: string }>>({})
  const [form, setForm] = useState<LessonForm>(() => restoreForm(state.progress))
  const [maze, setMaze] = useState(() => restoreMaze(state.progress))
  const [traceIndex, setTraceIndex] = useState(() => restoreTraceIndex(state.progress))
  const [tracePlaying, setTracePlaying] = useState(false)
  const [rrRuns, setRrRuns] = useState<{ a: RoundRobinRun; b: RoundRobinRun } | null>(null)
  const [rrErrors, setRrErrors] = useState<string[]>([])

  const ephemeral = state.read.status === 'unreadable'
  const currentIndex = stepIndex(lesson, state.progress.stepId)
  const currentStep = lesson.steps[currentIndex]
  const completed = state.progress.status === 'completed'
  const mazeRun = useMemo(() => runMaze(maze), [maze])
  const predictionRun = useMemo(() => runMaze(defaultMaze()), [])

  const applyLesson = (next: TeachingLessonProgress, extra?: (record: TeachingRecord) => TeachingRecord): boolean => {
    if (ephemeral) {
      setState(current => ({ ...current, progress: next }))
      return true
    }
    const result = commitTeachingRecord(record => {
      const withLesson = { ...record, lessons: { ...record.lessons, [lesson.id]: next } }
      return extra ? extra(withLesson) : withLesson
    }, { workspaceId, expectedRevision: state.revision })
    if (!result.ok) {
      setSaveError(result.reason === 'workspace_changed'
        ? '另一个标签页已切换工作区。本页尚未保存，请重新载入。'
        : result.reason === 'conflict'
          ? '另一个标签页已更新本机进度。请重新载入后再保存。'
          : result.reason === 'unreadable'
            ? '本机进度现在无法读取，本次不会覆盖原值。'
            : '未保存，请重试。')
      return false
    }
    setState({ read: { status: 'ready', record: result.record }, progress: result.record.lessons[lesson.id], revision: result.record.revision })
    setSaveError('')
    return true
  }

  const reload = () => {
    if (getWorkspaceId() !== workspaceId) {
      window.location.reload()
      return
    }
    const next = loadRunner(lesson, workspaceId)
    setState(next)
    setForm(restoreForm(next.progress))
    setMaze(restoreMaze(next.progress))
    setTraceIndex(restoreTraceIndex(next.progress))
    setTracePlaying(false)
    setRrRuns(null)
    setRrErrors([])
    setSaveError('')
    setFeedback({})
  }

  const clearFeedback = (stepId: string) => {
    setFeedback(current => {
      if (!current[stepId]) return current
      const next = { ...current }
      delete next[stepId]
      return next
    })
  }

  const updateForm = (patch: Partial<LessonForm>) => {
    setForm(current => ({ ...current, ...patch }))
    clearFeedback(currentStep.id)
  }

  const openHint = (level: 1 | 2) => {
    if (level <= (state.progress.hintsByStep?.[currentStep.id] ?? 0)) return
    applyLesson({
      ...state.progress,
      hintsByStep: { ...state.progress.hintsByStep, [currentStep.id]: level },
      updatedAt: new Date().toISOString(),
    })
  }

  const recordAttempt = (
    step: TeachingStepDefinition,
    outcome: 'matched' | 'not_matched' | 'observed',
    answer: TeachingAnswerValue,
    extraLesson?: Partial<TeachingLessonProgress>,
  ): boolean => {
    const level = state.progress.hintsByStep?.[step.id] ?? 0
    const assistance: TeachingAssistance = level === 2 && step.id === 'weighted-boundary'
      ? 'revealed' : level > 0 ? 'hint' : 'none'
    const { lesson: recorded } = recordStepAttempt(state.progress, {
      lessonId: lesson.id,
      stepId: step.id,
      kind: step.kind,
      outcome,
      assistance,
      answer,
      at: new Date().toISOString(),
    })
    return applyLesson({ ...recorded, ...extraLesson })
  }

  // Only the draft field: a full progress snapshot would overwrite the
  // attempts recorded by the same command with stale ones.
  const draftPatch = (stepId: string, value: TeachingAnswerValue): Partial<TeachingLessonProgress> => ({
    draft: { ...state.progress.draft, [stepId]: value },
  })

  const goToStep = (stepId: string) => {
    const ok = applyLesson({ ...state.progress, stepId, status: 'in_progress', updatedAt: new Date().toISOString() })
    if (ok) setFeedback({})
  }

  const completeLesson = () => {
    const now = new Date()
    const next: TeachingLessonProgress = {
      ...state.progress,
      status: 'completed',
      stepId: currentStep.id,
      updatedAt: now.toISOString(),
    }
    const ok = applyLesson(next, record => lesson.review
      ? ensureTeachingReviewCard(record, {
        lessonId: lesson.id,
        relationId: lesson.review.relationId,
        variantId: lesson.review.variantId,
        now,
      })
      : record)
    if (ok) setFeedback(current => ({ ...current, [currentStep.id]: {
      ok: true,
      text: ephemeral ? '本次试用已结束；进度和复习卡都不会保存。' : '复习卡会在到期后出现在首页。',
    } }))
  }

  return (
    <PageShell title={lesson.title} icon={<Lightbulb size={18} />} actions={<Link to="/home" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-meta text-text-secondary hover:bg-surface-muted hover:text-text-primary"><ArrowLeft size={14} />返回首页</Link>}>
      {ephemeral && (
        <p role="alert" className="mb-4 rounded-card border border-warning/40 bg-surface-soft px-3 py-2 text-meta leading-5 text-text-secondary">
          本机教学进度无法读取，原值已保留。本次只在本页临时试用，不会保存。
        </p>
      )}
      {saveError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-danger/40 bg-surface-soft px-3 py-2 text-meta leading-5 text-text-secondary">
          <AlertCircle size={14} className="text-danger" />
          <span>{saveError}</span>
          <button type="button" onClick={reload} className="font-medium text-accent hover:underline">重新载入</button>
        </div>
      )}
      <nav aria-label="课程步骤" className="mb-4 flex flex-wrap gap-1.5">
        {lesson.steps.map((step, index) => (
          <span key={step.id} aria-current={index === currentIndex ? 'step' : undefined}
            className={`rounded-full border px-2.5 py-1 text-[11px] ${index === currentIndex ? 'border-accent bg-accent-soft font-medium text-accent' : index < currentIndex ? 'border-border bg-surface text-text-secondary' : 'border-border bg-surface-soft text-text-muted'}`}>
            {index + 1}. {step.title}
          </span>
        ))}
      </nav>

      <section className="rounded-panel border border-border bg-surface p-5 sm:p-6">
        <h2 className="text-[18px] font-semibold tracking-title text-text-primary">{currentStep.title}</h2>
        <p className="mt-2 max-w-3xl text-body leading-6 text-text-secondary">{currentStep.prompt}</p>
        {!completed && <HintBlock step={currentStep} level={state.progress.hintsByStep?.[currentStep.id] ?? 0} onLevel={openHint} />}

        <div className="mt-5">
          {currentStep.id === 'maze-predict' && (
            <PredictionStep
              selected={form.prediction}
              onSelect={next => {
                updateForm({ prediction: next })
                if (!state.progress.attemptsByStep['maze-predict']) {
                  applyLesson({ ...state.progress, ...draftPatch('maze-predict', next) })
                }
              }}
              run={predictionRun}
              attempts={state.progress.attemptsByStep['maze-predict']}
              feedback={feedback['maze-predict']}
              onRetry={() => clearFeedback('maze-predict')}
              onSubmit={() => {
                const correct = cellsAtDistance(predictionRun, 2)
                const outcome = sameCellSet(form.prediction, correct) ? 'matched' : 'not_matched'
                const ok = recordAttempt(currentStep, outcome, [...form.prediction], draftPatch('maze-predict', [...form.prediction]))
                if (!ok) return
                setFeedback(current => ({
                  ...current,
                  'maze-predict': {
                    ok: outcome === 'matched',
                    text: outcome === 'matched'
                      ? `正确。距离恰好为 2 的格子是 ${correct.map(key => `(${key})`).join('、')}。`
                      : `再看一层：距离恰好为 2 的格子是 ${correct.map(key => `(${key})`).join('、')}；起点距离是 0，不在这两个格子里。`,
                  },
                }))
              }}
            />
          )}
          {currentStep.id === 'maze-trace' && (
            <TraceStep
              maze={maze}
              run={mazeRun}
              index={traceIndex}
              playing={tracePlaying}
              onIndex={setTraceIndex}
              onPlaying={setTracePlaying}
              onToggle={cell => {
                setTracePlaying(false)
                setTraceIndex(0)
                setMaze(current => toggleWall(current, cell))
                clearFeedback('maze-trace')
                if (!state.progress.attemptsByStep['maze-predict']) {
                  setForm(current => ({ ...current, prediction: [] }))
                }
              }}
              onReset={() => {
                setTracePlaying(false)
                setTraceIndex(0)
                setMaze(defaultMaze())
                clearFeedback('maze-trace')
                if (!state.progress.attemptsByStep['maze-predict']) {
                  setForm(current => ({ ...current, prediction: [] }))
                }
              }}
              attempts={state.progress.attemptsByStep['maze-trace']}
              feedback={feedback['maze-trace']}
              onRecord={() => {
                const answer: TeachingAnswerValue = {
                  reachable: mazeRun.reachable,
                  exitDistance: mazeRun.exitDistance ?? -1,
                  observedIndex: traceIndex,
                }
                const ok = recordAttempt(currentStep, 'observed', answer, {
                  draft: {
                    ...state.progress.draft,
                    'maze-trace': { walls: maze.walls.map(cell => `${cell.row},${cell.col}`), observedIndex: traceIndex },
                  },
                })
                if (!ok) return
                setFeedback(current => ({
                  ...current,
                  'maze-trace': {
                    ok: true,
                    text: mazeRun.reachable
                      ? `出口最短距离是 ${mazeRun.exitDistance}。当前格子在第 ${mazeRun.steps[traceIndex]?.layer ?? 0} 层；同一层会先于下一层被处理。`
                      : '出口不可达：起点被墙围住时没有距离，BFS 不会用 0 表示不可达。',
                  },
                }))
              }}
            />
          )}
          {currentStep.id === 'word-transfer' && (
            <WordStep
              form={form}
              onForm={updateForm}
              attempts={state.progress.attemptsByStep['word-transfer']}
              feedback={feedback['word-transfer']}
              onSubmit={() => {
                const route = form.wordRoute.split(/[\s,，>→-]+/).filter(Boolean)
                const check = checkWordRoute(route)
                const provided = Number(form.wordChanges)
                const answer: TeachingAnswerValue = { changes: Number.isFinite(provided) ? provided : -1, route }
                let outcome: 'matched' | 'not_matched' = 'not_matched'
                let text: string
                if (!check.ok) {
                  text = `这条路不合法：${wordRouteRejectionLabel(check.reason)}`
                } else if (check.shortest === null) {
                  text = '从 hit 到 cog 在词表里没有路径，因此不可达。'
                } else if (check.length !== check.shortest) {
                  text = `这条路合法，但不是最短：它用了 ${check.length} 次，最少是 ${check.shortest} 次。`
                } else if (!Number.isInteger(provided) || provided !== check.length) {
                  text = `路线合法，但变换次数应为 ${check.length}，你写成了 ${form.wordChanges || '空'}。`
                } else {
                  outcome = 'matched'
                  text = `正确：最短 ${check.shortest} 次。`
                }
                const ok = recordAttempt(currentStep, outcome, answer, draftPatch('word-transfer', answer))
                if (!ok) return
                setFeedback(current => ({ ...current, 'word-transfer': { ok: outcome === 'matched', text } }))
              }}
            />
          )}
          {currentStep.id === 'weighted-boundary' && (
            <WeightedStep
              form={form}
              onForm={updateForm}
              attempts={state.progress.attemptsByStep['weighted-boundary']}
              feedback={feedback['weighted-boundary']}
              onSubmit={() => {
                const facts = weightedFacts()
                const edges = Number(form.weightedEdges)
                const cost = Number(form.weightedCost)
                const equivalence = form.weightedEquivalence
                const outcome = edges === facts.minEdges && cost === facts.minCost && equivalence === 'positive'
                  ? 'matched' as const
                  : 'not_matched' as const
                const answer: TeachingAnswerValue = {
                  minEdges: Number.isFinite(edges) ? edges : -1,
                  minCost: Number.isFinite(cost) ? cost : -1,
                  equivalence: equivalence || 'unset',
                }
                let text: string
                if (outcome === 'matched') {
                  text = `正确：最少边数是 ${facts.minEdges}，最低总代价是 ${facts.minCost}。只有所有正边权相同时，BFS 的最少边数才同时是最低代价。`
                } else if (edges !== facts.minEdges) {
                  text = `边数看 ${facts.directEdges} 条直达和 ${facts.detourEdges} 条绕行：最少是 ${facts.minEdges} 条，不是 ${form.weightedEdges || '空'}。`
                } else if (cost !== facts.minCost) {
                  text = `代价要相加：直达代价 ${facts.directCost}，绕行代价 ${facts.detourCost}，最低总代价是 ${facts.minCost}。`
                } else {
                  text = '两个目标只在所有边权相同且为正时等价；否则最少边数不保证最低总代价。'
                }
                const ok = recordAttempt(currentStep, outcome, answer, draftPatch('weighted-boundary', answer))
                if (!ok) return
                setFeedback(current => ({ ...current, 'weighted-boundary': { ok: outcome === 'matched', text } }))
              }}
            />
          )}
          {currentStep.id === 'recap' && (
            <RecapStep form={form} onForm={updateForm} attempts={state.progress.attemptsByStep} completed={completed} feedback={feedback[currentStep.id]} onComplete={completeLesson} />
          )}
          {currentStep.id === 'rr-predict' && (
            <RoundRobinPredictStep
              form={form}
              onForm={updateForm}
              attempts={state.progress.attemptsByStep['rr-predict']}
              feedback={feedback['rr-predict']}
              onSubmit={() => {
                const run = runRoundRobin(defaultProcesses(), 2)
                const switches = Number(form.rrSwitches)
                const outcome = form.rrFirst === 'A' && switches === run.switches ? 'matched' as const : 'not_matched' as const
                const answer: TeachingAnswerValue = { first: form.rrFirst || 'unset', switches: Number.isFinite(switches) ? switches : -1 }
                const ok = recordAttempt(currentStep, outcome, answer, draftPatch('rr-predict', answer))
                if (!ok) return
                setFeedback(current => ({
                  ...current,
                  'rr-predict': {
                    ok: outcome === 'matched',
                    text: outcome === 'matched'
                      ? `正确：时刻 0 开始运行 A，切换 ${run.switches} 次。`
                      : `先看队列：A 在时刻 0 开始；按片段数连续不同进程的边界，切换是 ${run.switches} 次。`,
                  },
                }))
              }}
            />
          )}
          {currentStep.id === 'rr-experiment' && (
            <RoundRobinExperimentStep
              form={form}
              onForm={next => {
                updateForm(next)
                if ('rrProcesses' in next || 'rrQuantumA' in next || 'rrQuantumB' in next) {
                  setRrRuns(null)
                  setRrErrors([])
                }
              }}
              runs={rrRuns}
              errors={rrErrors}
              attempts={state.progress.attemptsByStep['rr-experiment']}
              feedback={feedback['rr-experiment']}
              onRun={() => {
                const parsed = parseProcessLines(form.rrProcesses)
                const quantumA = Number(form.rrQuantumA)
                const quantumB = Number(form.rrQuantumB)
                const errors = [...new Set([
                  ...parsed.errors,
                  ...validateProcesses(parsed.processes, quantumA),
                  ...validateProcesses(parsed.processes, quantumB),
                ])]
                if (Number.isInteger(quantumA) && Number.isInteger(quantumB) && quantumA === quantumB) errors.push('两个时间片需要不同，才能比较。')
                setRrErrors(errors)
                if (errors.length) {
                  setRrRuns(null)
                  return
                }
                setRrRuns({ a: runRoundRobin(parsed.processes, quantumA), b: runRoundRobin(parsed.processes, quantumB) })
              }}
              onRecord={() => {
                if (!rrRuns) return
                const answer: TeachingAnswerValue = {
                  quantumA: rrRuns.a.quantum,
                  switchesA: rrRuns.a.switches,
                  quantumB: rrRuns.b.quantum,
                  switchesB: rrRuns.b.switches,
                }
                const ok = recordAttempt(currentStep, 'observed', answer, {
                  draft: {
                    ...state.progress.draft,
                    'rr-experiment': {
                      processes: form.rrProcesses,
                      quantumA: form.rrQuantumA,
                      quantumB: form.rrQuantumB,
                    },
                  },
                })
                if (!ok) return
                setFeedback(current => ({
                  ...current,
                  'rr-experiment': {
                    ok: true,
                    text: `时间片 ${rrRuns.a.quantum} 切换 ${rrRuns.a.switches} 次，时间片 ${rrRuns.b.quantum} 切换 ${rrRuns.b.switches} 次；切换成本不计入时间线。`,
                  },
                }))
              }}
            />
          )}
          {currentStep.id === 'rr-recap' && (
            <RecapStep
              variant="round-robin"
              form={form}
              onForm={updateForm}
              attempts={state.progress.attemptsByStep}
              completed={completed}
              feedback={feedback[currentStep.id]}
              onComplete={completeLesson}
            />
          )}
        </div>

        {completed ? (
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
            {!ephemeral && <p role="status" className="text-meta text-success">已学完此课。</p>}
            <Button variant="primary" size="sm" onClick={() => navigate('/home')}>返回首页</Button>
            <Link to="/workspace" state={{ openPanel: 'problem' }} className="text-meta font-medium text-accent hover:underline">去题库继续练习</Link>
          </div>
        ) : (
          <StepFooter
            lesson={lesson}
            step={currentStep}
            attempts={state.progress.attemptsByStep[currentStep.id]}
            onNext={() => {
              const next = lesson.steps[currentIndex + 1]
              if (next) goToStep(next.id)
            }}
            onHome={() => navigate('/home')}
          />
        )}
      </section>
    </PageShell>
  )
}

function HintBlock({ step, level, onLevel }: { step: TeachingStepDefinition; level: 0 | 1 | 2; onLevel: (level: 1 | 2) => void }) {
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onLevel(1)} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-2.5 text-meta text-text-secondary hover:border-ink-450 hover:text-text-primary">
          <Lightbulb size={13} />提示 1
        </button>
        {level >= 1 && <button type="button" onClick={() => onLevel(2)} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-2.5 text-meta text-text-secondary hover:border-ink-450 hover:text-text-primary"><Lightbulb size={13} />提示 2</button>}
      </div>
      {level >= 1 && <p className="mt-2 text-meta leading-5 text-text-secondary">提示 1：{step.hints[0]}</p>}
      {level >= 2 && <p className="mt-1 text-meta leading-5 text-text-secondary">提示 2：{step.hints[1]}</p>}
      {level > 0 && <p className="mt-1 text-[11px] text-text-muted">{level === 2 && step.id === 'weighted-boundary' ? '已看过部分答案' : '已使用提示'}；不当作无提示证据。</p>}
    </div>
  )
}

function PredictionStep({ selected, onSelect, run, attempts, feedback, onSubmit, onRetry }: {
  selected: string[]
  onSelect: (cells: string[]) => void
  run: MazeRun
  attempts?: TeachingStepAttempts
  feedback?: { ok: boolean; text: string }
  onSubmit: () => void
  onRetry: () => void
}) {
  const toggle = (cell: Cell) => {
    const key = `${cell.row},${cell.col}`
    onSelect(selected.includes(key) ? selected.filter(item => item !== key) : [...selected, key])
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      <div>
        <MazeFigure maze={defaultMaze()} selected={selected} interactive toggleLabel="切换选择" onToggleWall={toggle} distances={attempts ? run.distances : undefined} />
        <p className="mt-2 text-meta text-text-secondary">已选 {selected.length} 个格子；点击格子切换选择。</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="primary" onClick={onSubmit}>提交预测</Button>
          {attempts && <Button onClick={onRetry}>重试</Button>}
        </div>
      </div>
      <div className="space-y-3">
        {attempts && (
          <div className="space-y-2">
            <AttemptSummary attempts={attempts} />
            <LayerDiagram run={run} />
          </div>
        )}
        {feedback && <Feedback text={feedback.text} ok={feedback.ok} />}
      </div>
    </div>
  )
}

function TraceStep({ maze, run, index, playing, onIndex, onPlaying, onToggle, onReset, attempts, feedback, onRecord }: {
  maze: MazeInput
  run: MazeRun
  index: number
  playing: boolean
  onIndex: (index: number) => void
  onPlaying: (playing: boolean) => void
  onToggle: (cell: Cell) => void
  onReset: () => void
  attempts?: TeachingStepAttempts
  feedback?: { ok: boolean; text: string }
  onRecord: () => void
}) {
  const snapshot = run.steps[Math.min(index, run.steps.length - 1)]
  return (
    <div className="space-y-4">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <MazeFigure maze={maze} interactive onToggleWall={onToggle} distances={snapshot?.distances}
          current={snapshot?.current} discovered={snapshot?.discovered} queue={snapshot?.queue} />
        <div className="space-y-3">
          <StepControls index={index} total={run.steps.length} playing={playing} onIndexChange={onIndex} onPlayingChange={onPlaying} label="迷宫遍历步进" />
          <Button size="sm" onClick={onReset}>重置迷宫</Button>
          <dl className="space-y-1 rounded-card border border-border bg-surface-soft p-3 text-[11px]">
            <div className="flex gap-2"><dt className="w-16 shrink-0 text-text-muted">当前出队</dt><dd className="text-text-secondary">{snapshot?.current ? `第 ${snapshot.current.row} 行第 ${snapshot.current.col} 列` : '起始快照'}</dd></div>
            <div className="flex gap-2"><dt className="w-16 shrink-0 text-text-muted">当前层</dt><dd className="text-text-secondary">{snapshot?.layer ?? 0}</dd></div>
            <div className="flex gap-2"><dt className="w-16 shrink-0 text-text-muted">新发现</dt><dd className="break-words text-text-secondary">{snapshot?.discovered.length ? snapshot.discovered.map(cell => `(${cell.row},${cell.col})`).join('、') : '无'}</dd></div>
            <div className="flex gap-2"><dt className="w-16 shrink-0 text-text-muted">出口距离</dt><dd className="text-text-secondary">{run.reachable ? run.exitDistance : '不可达'}</dd></div>
          </dl>
          {!run.reachable && <p role="status" className="text-meta leading-5 text-warning">出口不可达：起点被墙围住时没有距离，不会用 0 表示。</p>}
          <Button onClick={onRecord}>记录这次观察</Button>
        </div>
      </div>
      {attempts && <AttemptSummary attempts={attempts} />}
      {feedback && <Feedback text={feedback.text} ok={feedback.ok} />}
    </div>
  )
}

function WordStep({ form, onForm, attempts, feedback, onSubmit }: {
  form: LessonForm
  onForm: (patch: Partial<LessonForm>) => void
  attempts?: TeachingStepAttempts
  feedback?: { ok: boolean; text: string }
  onSubmit: () => void
}) {
  return (
    <div className="space-y-3">
      <p className="text-meta text-text-secondary">词表：{WORD_LIST.join('、')}；起点 {WORD_START}，终点 {WORD_TARGET}。</p>
      <div className="flex flex-wrap gap-2">
        <label className="text-meta text-text-secondary">最少变换次数
          <input inputMode="numeric" value={form.wordChanges} onChange={event => onForm({ wordChanges: event.target.value })}
            className="ml-2 h-9 w-20 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
        </label>
      </div>
      <label className="block text-meta text-text-secondary">候选路线（用 → 或 &gt; 分隔）
        <input value={form.wordRoute} onChange={event => onForm({ wordRoute: event.target.value })} placeholder="起点 → 中间词 → 终点"
          className="mt-1 h-10 w-full min-w-0 rounded-md border border-border bg-surface px-2.5 text-meta text-text-primary outline-none focus:border-accent" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={onSubmit}>提交路线</Button>
        <Button onClick={() => onForm({ wordChanges: '5', wordRoute: 'hit hot dot lot log cog' })}>填入合法偏长示例</Button>
        <Button onClick={() => onForm({ wordChanges: '2', wordRoute: 'hit dot cog' })}>填入违规示例</Button>
      </div>
      {attempts && <AttemptSummary attempts={attempts} />}
      {feedback && <Feedback text={feedback.text} ok={feedback.ok} />}
    </div>
  )
}

function WeightedStep({ form, onForm, attempts, feedback, onSubmit }: {
  form: LessonForm
  onForm: (patch: Partial<LessonForm>) => void
  attempts?: TeachingStepAttempts
  feedback?: { ok: boolean; text: string }
  onSubmit: () => void
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      <div>
        <WeightedDiagram />
        <p className="mt-2 text-[11px] leading-5 text-text-muted">边权是题目给定信息；提交前不显示答案。</p>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-3">
          <label className="text-meta text-text-secondary">最少边数
            <input inputMode="numeric" value={form.weightedEdges} onChange={event => onForm({ weightedEdges: event.target.value })}
              className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
          </label>
          <label className="text-meta text-text-secondary">最低总代价
            <input inputMode="numeric" value={form.weightedCost} onChange={event => onForm({ weightedCost: event.target.value })}
              className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
          </label>
        </div>
        <label className="block text-meta text-text-secondary">最少边数与最低总代价何时等价？
          <select value={form.weightedEquivalence} onChange={event => onForm({ weightedEquivalence: event.target.value as LessonForm['weightedEquivalence'] })}
            className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent">
            <option value="">请选择</option>
            <option value="positive">所有边权相同且为正时</option>
            <option value="any">任何时候</option>
            <option value="negative">只有存在负权时</option>
          </select>
        </label>
        <Button variant="primary" onClick={onSubmit}>提交判断</Button>
        {attempts && (
          <dl className="grid gap-1 rounded-card border border-border bg-surface-soft px-3 py-2 text-[11px] leading-5 text-text-secondary sm:grid-cols-2">
            <div><dt className="inline text-text-muted">直达：</dt><dd className="inline">1 步 / 代价 10</dd></div>
            <div><dt className="inline text-text-muted">绕行：</dt><dd className="inline">2 步 / 代价 2</dd></div>
          </dl>
        )}
        {attempts && <AttemptSummary attempts={attempts} />}
        {feedback && <Feedback text={feedback.text} ok={feedback.ok} />}
      </div>
    </div>
  )
}

function RoundRobinPredictStep({ form, onForm, attempts, feedback, onSubmit }: {
  form: LessonForm
  onForm: (patch: Partial<LessonForm>) => void
  attempts?: TeachingStepAttempts
  feedback?: { ok: boolean; text: string }
  onSubmit: () => void
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-meta text-text-secondary">时刻 0 开始运行
          <select value={form.rrFirst} onChange={event => onForm({ rrFirst: event.target.value })}
            className="ml-2 h-9 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent">
            <option value="">请选择</option>
            {defaultProcesses().map(process => <option key={process.id} value={process.id}>{process.id}</option>)}
          </select>
        </label>
        <label className="text-meta text-text-secondary">切换次数
          <input inputMode="numeric" value={form.rrSwitches} onChange={event => onForm({ rrSwitches: event.target.value })}
            className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
        </label>
      </div>
      <p className="text-[11px] leading-5 text-text-muted">夹具：A(0,5)、B(1,3)、C(2,1)，时间片 2。切换成本记为 0。</p>
      <Button variant="primary" onClick={onSubmit}>提交预测</Button>
      {attempts && <AttemptSummary attempts={attempts} />}
      {feedback && <Feedback text={feedback.text} ok={feedback.ok} />}
    </div>
  )
}

function RoundRobinExperimentStep({ form, onForm, runs, errors, attempts, feedback, onRun, onRecord }: {
  form: LessonForm
  onForm: (patch: Partial<LessonForm>) => void
  runs: { a: RoundRobinRun; b: RoundRobinRun } | null
  errors: string[]
  attempts?: TeachingStepAttempts
  feedback?: { ok: boolean; text: string }
  onRun: () => void
  onRecord: () => void
}) {
  return (
    <div className="space-y-3">
      <label className="block text-meta text-text-secondary">进程（每行：ID 到达时间 运行时间）
        <textarea value={form.rrProcesses} onChange={event => onForm({ rrProcesses: event.target.value })} rows={4}
          className="mt-1 w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2 font-mono text-meta text-text-primary outline-none focus:border-accent" />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-meta text-text-secondary">时间片 A
          <input inputMode="numeric" value={form.rrQuantumA} onChange={event => onForm({ rrQuantumA: event.target.value })}
            className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
        </label>
        <label className="text-meta text-text-secondary">时间片 B
          <input inputMode="numeric" value={form.rrQuantumB} onChange={event => onForm({ rrQuantumB: event.target.value })}
            className="ml-2 h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta text-text-primary outline-none focus:border-accent" />
        </label>
        <Button variant="primary" onClick={onRun}>运行两种时间片</Button>
      </div>
      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-card border border-danger/40 bg-surface-soft px-3 py-2 text-meta leading-5 text-text-secondary">
          {errors.map((error, index) => <li key={index}>{error}</li>)}
        </ul>
      )}
      {runs && (
        <div className="grid gap-4 lg:grid-cols-2">
          <RoundRobinTimeline run={runs.a} title={`时间片 ${runs.a.quantum}`} />
          <RoundRobinTimeline run={runs.b} title={`时间片 ${runs.b.quantum}`} />
          <div className="lg:col-span-2">
            <table className="w-full border-collapse text-left text-[11px]">
              <caption className="pb-1 text-left text-text-muted">首次响应时间 = 第一次运行时刻 − 到达时刻</caption>
              <thead><tr className="border-b border-border text-text-muted"><th className="py-1 pr-3">进程</th><th className="py-1 pr-3">时间片 {runs.a.quantum}</th><th className="py-1">时间片 {runs.b.quantum}</th></tr></thead>
              <tbody>
                {Object.keys(runs.a.responseTimes).map(id => (
                  <tr key={id} className="border-b border-border/60 text-text-secondary">
                    <th scope="row" className="py-1 pr-3 font-medium text-text-primary">{id}</th>
                    <td className="py-1 pr-3 tabular-nums">{runs.a.responseTimes[id]}</td>
                    <td className="py-1 tabular-nums">{runs.b.responseTimes[id]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-text-secondary">切换次数（不计切换成本）：时间片 {runs.a.quantum} → {runs.a.switches}；时间片 {runs.b.quantum} → {runs.b.switches}。</p>
            <Button className="mt-2" onClick={onRecord}>记录这次观察</Button>
          </div>
        </div>
      )}
      {attempts && <AttemptSummary attempts={attempts} />}
      {feedback && <Feedback text={feedback.text} ok={feedback.ok} />}
    </div>
  )
}

function RecapStep({ variant, form, onForm, attempts, completed, feedback, onComplete }: {
  variant?: 'round-robin'
  form: LessonForm
  onForm: (patch: Partial<LessonForm>) => void
  attempts: Record<string, TeachingStepAttempts>
  completed: boolean
  feedback?: { ok: boolean; text: string }
  onComplete: () => void
}) {
  const submitted = Object.keys(attempts).filter(stepId => stepId !== 'recap').length
  return (
    <div className="space-y-3">
      <ul className="list-disc space-y-1 pl-5 text-meta leading-5 text-text-secondary">
        {variant === 'round-robin' ? (
          <>
            <li>就绪队列按 FIFO；同一时刻到达的进程按输入顺序进入队列。</li>
            <li>时间片结束时先放入新到达的进程，再放回未完成的当前进程。</li>
            <li>首次响应时间是第一次运行时刻减去到达时刻，不是完成时间。</li>
            <li>切换只统计连续非空闲片段之间的不同进程，不计切换成本。</li>
          </>
        ) : (
          <>
            <li>队列先处理浅层，每个格子第一次被发现时就确定距离。</li>
            <li>出口最短距离由层数给出，不用 0 表示不可达。</li>
            <li>最少边数只保证步数；只有所有正边权相同时才等于最低总代价。</li>
            <li>单词变换是状态图上的 BFS，合法路线不一定最短。</li>
          </>
        )}
      </ul>
      <label className="block text-meta text-text-secondary">写一句自己的解释（只留在本页，不写入长期记录）
        <textarea value={form.recap} onChange={event => onForm({ recap: event.target.value })} rows={3}
          className="mt-1 w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2 text-meta text-text-primary outline-none focus:border-accent" />
      </label>
      <p className="text-[11px] text-text-muted">已形成 {submitted} 步有效尝试。完成只表示「学完此课」，不是判题通过。</p>
      {!completed && <Button variant="primary" onClick={onComplete}>完成此课</Button>}
      {feedback && <Feedback text={feedback.text} ok={feedback.ok} />}
    </div>
  )
}

function StepFooter({ lesson, step, attempts, onNext, onHome }: {
  lesson: TeachingLessonDefinition
  step: TeachingStepDefinition
  attempts?: TeachingStepAttempts
  onNext: () => void
  onHome: () => void
}) {
  const stepPosition = stepIndex(lesson, step.id)
  const isLast = stepPosition === lesson.steps.length - 1
  if (!attempts) {
    return <p className="mt-5 border-t border-border pt-4 text-[11px] text-text-muted">先形成一次有效尝试并看过反馈，再继续下一步。</p>
  }
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
      <p className="text-meta text-text-secondary">这一步已有 {attempts.attemptNo} 次有效提交；首答会保留。</p>
      {!isLast && <Button variant="primary" size="sm" onClick={onNext}>下一步<ArrowRight size={14} /></Button>}
      <Button size="sm" onClick={onHome}>完成并返回</Button>
    </div>
  )
}

function AttemptSummary({ attempts }: { attempts: TeachingStepAttempts }) {
  const first = attempts.first
  const latest = attempts.latest ?? attempts.first
  return (
    <div className="space-y-1 rounded-card border border-border bg-surface-soft px-3 py-2 text-[11px] leading-5">
      <p><span className="text-text-muted">首答：</span><span className="break-words text-text-secondary">{answerText(first.answer)}</span><span className="text-text-muted">（{first.outcome === 'matched' ? '正确' : first.outcome === 'not_matched' ? '未匹配' : '已观察'}，{assistanceText(first.assistance)}）</span></p>
      {attempts.latest && attempts.latest.id !== first.id && (
        <p><span className="text-text-muted">最后一答：</span><span className="break-words text-text-secondary">{answerText(latest.answer)}</span><span className="text-text-muted">（{latest.outcome === 'matched' ? '正确' : latest.outcome === 'not_matched' ? '未匹配' : '已观察'}，{assistanceText(latest.assistance)}）</span></p>
      )}
      <p className="text-[11px] text-text-muted">只保留首答和最后一答，不宣称保存全部尝试。</p>
    </div>
  )
}

function Feedback({ text, ok }: { text: string; ok: boolean }) {
  return <p role="status" className={`rounded-card border px-3 py-2 text-meta leading-5 ${ok ? 'border-success/40 text-text-secondary' : 'border-warning/40 text-text-secondary'}`}>{text}</p>
}

function answerText(answer: TeachingAnswerValue | undefined): string {
  if (answer === undefined) return '无'
  if (typeof answer === 'string' || typeof answer === 'number' || typeof answer === 'boolean') return String(answer)
  if (Array.isArray(answer)) return answer.length ? answer.join('、') : '空'
  if (Array.isArray(answer.route)) return `${answer.route.join(' → ')}（${answer.changes} 次）`
  return Object.entries(answer).map(([key, value]) => `${key}=${Array.isArray(value) ? value.join('/') : value}`).join('，')
}

function assistanceText(assistance: TeachingAssistance): string {
  return assistance === 'none' ? '无提示' : assistance === 'hint' ? '有提示' : '看过解析'
}

function loadRunner(lesson: TeachingLessonDefinition, workspaceId: string): RunnerState {
  const read = readTeachingRecord(workspaceId)
  return { read, progress: restoreProgress(read, lesson), revision: read.status === 'ready' ? read.record.revision : 0 }
}

function restoreProgress(read: TeachingReadResult, lesson: TeachingLessonDefinition): TeachingLessonProgress {
  const stored = read.status === 'ready' ? read.record.lessons[lesson.id] : undefined
  const now = new Date().toISOString()
  if (!stored) {
    return { contentVersion: lesson.contentVersion, stepId: lesson.steps[0].id, status: 'in_progress', updatedAt: now, draft: {}, attemptsByStep: {} }
  }
  const { completed, migrated, stepId } = normalizeLessonProgress(lesson.id, stored)!
  return {
    ...stored,
    contentVersion: lesson.contentVersion,
    stepId,
    status: completed ? 'completed' : 'in_progress',
    hintsByStep: migrated ? undefined : stored.hintsByStep,
    updatedAt: migrated ? now : stored.updatedAt,
  }
}

function restoreForm(progress: TeachingLessonProgress): LessonForm {
  const draft = progress.draft
  const prediction = Array.isArray(draft['maze-predict'])
    ? draft['maze-predict'].filter((value): value is string => typeof value === 'string')
    : []
  const wordRoute = draftField(draft['word-transfer'], 'route')
  const equivalence = draftField(draft['weighted-boundary'], 'equivalence')
  return {
    prediction,
    wordChanges: draftText(draft['word-transfer'], 'changes'),
    wordRoute: Array.isArray(wordRoute) ? wordRoute.filter(value => typeof value === 'string').join(' → ') : '',
    weightedEdges: draftText(draft['weighted-boundary'], 'minEdges'),
    weightedCost: draftText(draft['weighted-boundary'], 'minCost'),
    weightedEquivalence: equivalence === 'positive' || equivalence === 'any' || equivalence === 'negative' ? equivalence : '',
    rrFirst: draftText(draft['rr-predict'], 'first'),
    rrSwitches: draftText(draft['rr-predict'], 'switches'),
    rrProcesses: draftText(draft['rr-experiment'], 'processes')
      || defaultProcesses().map(process => `${process.id} ${process.arrival} ${process.burst}`).join('\n'),
    rrQuantumA: draftText(draft['rr-experiment'], 'quantumA') || '2',
    rrQuantumB: draftText(draft['rr-experiment'], 'quantumB') || '4',
    recap: '',
  }
}

function draftField(value: TeachingAnswerValue | undefined, key: string): unknown {
  return value && typeof value === 'object' && !Array.isArray(value) ? value[key] : undefined
}

function draftText(value: TeachingAnswerValue | undefined, key: string): string {
  const field = draftField(value, key)
  return typeof field === 'string' || typeof field === 'number' ? String(field) : ''
}

function restoreMaze(progress: TeachingLessonProgress) {
  const draftWalls = draftField(progress.draft['maze-trace'], 'walls')
  const base = defaultMaze()
  if (!Array.isArray(draftWalls)) return base
  const walls = draftWalls
    .filter((value): value is string => typeof value === 'string')
    .map(value => value.split(',').map(Number))
    .filter(parts => parts.length === 2 && parts.every(Number.isInteger))
    .map(([row, col]) => ({ row, col }))
  return { ...base, walls }
}

function restoreTraceIndex(progress: TeachingLessonProgress): number {
  const observedIndex = draftField(progress.draft['maze-trace'], 'observedIndex')
  return typeof observedIndex === 'number' && Number.isInteger(observedIndex) && observedIndex >= 0
    ? observedIndex
    : 0
}

