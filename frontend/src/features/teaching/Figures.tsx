import { useState, type ReactNode } from 'react'
import {
  cellKey, cellLabel, isWall, type Cell, type MazeInput, type MazeRun,
} from './bfsLesson'
import { formatSlice, type RoundRobinRun } from './roundRobin'
import StepControls from './StepControls'

const CELL = 88
const GAP = 12
const PAD = 10

type MazeFigureProps = {
  maze: MazeInput
  selected?: readonly string[]
  /** Present only after submission; before that no depth may leak. */
  distances?: Record<string, number>
  current?: Cell | null
  discovered?: readonly Cell[]
  queue?: readonly Cell[]
  onToggleWall?: (cell: Cell) => void
  interactive?: boolean
  toggleLabel?: string
}

export function MazeFigure({
  maze, selected = [], distances, current = null, discovered = [], queue = [], onToggleWall, interactive = false, toggleLabel = '切换墙',
}: MazeFigureProps) {
  const selectedKeys = new Set(selected)
  const discoveredKeys = new Set(discovered.map(cellKey))
  const size = maze.size * CELL + (maze.size - 1) * GAP + PAD * 2
  return (
    <div className="min-w-0">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        role={interactive ? 'group' : 'img'}
        aria-label="3 乘 3 迷宫：起点左上、出口右下，中央可切换为墙。选择格子后再提交。"
        className="block h-auto w-full max-w-[360px]"
      >
        {Array.from({ length: maze.size }, (_, rowIndex) =>
          Array.from({ length: maze.size }, (_, colIndex) => {
            const cell = { row: rowIndex + 1, col: colIndex + 1 }
            const key = cellKey(cell)
            const x = PAD + colIndex * (CELL + GAP)
            const y = PAD + rowIndex * (CELL + GAP)
            const wall = isWall(maze, cell)
            const start = cell.row === maze.start.row && cell.col === maze.start.col
            const exit = cell.row === maze.exit.row && cell.col === maze.exit.col
            const picked = selectedKeys.has(key)
            const isCurrent = current !== null && current.row === cell.row && current.col === cell.col
            const isDiscovered = discoveredKeys.has(key)
            const distance = distances ? distances[key] : undefined
            const canToggle = interactive && !start && !exit && Boolean(onToggleWall)
            const label = [
              cellLabel(cell),
              wall ? '墙' : '通路',
              start ? '起点' : '',
              exit ? '出口' : '',
              picked ? '已选' : '',
              isCurrent ? '当前出队' : '',
              distance !== undefined ? `距离 ${distance}` : distances && !wall ? '未到达' : '',
            ].filter(Boolean).join('，')
            const toggle = () => { if (canToggle) onToggleWall?.(cell) }
            return (
              <g
                key={key}
                role={canToggle ? 'button' : undefined}
                tabIndex={canToggle ? 0 : undefined}
                aria-label={canToggle ? `${label}；按回车${toggleLabel}` : label}
                onClick={canToggle ? toggle : undefined}
                onKeyDown={canToggle ? event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    toggle()
                  }
                } : undefined}
                className={canToggle ? 'cursor-pointer' : undefined}
              >
                <rect
                  x={x} y={y} width={CELL} height={CELL} rx={12}
                  className={wall ? 'fill-surface-muted stroke-line-300' : picked ? 'fill-accent-soft stroke-accent' : 'fill-surface stroke-line-300'}
                  strokeWidth={isCurrent ? 3.5 : picked || start || exit ? 2.5 : 1.5}
                  style={isCurrent ? { stroke: 'rgb(var(--warning-rgb))' } : isDiscovered ? { stroke: 'rgb(var(--success-rgb))' } : undefined}
                />
                <text x={x + CELL / 2} y={y + CELL / 2 + 5} textAnchor="middle" fontSize="15" fontWeight="600"
                  className="fill-text-primary" pointerEvents="none">
                  {start ? '起' : exit ? '终' : wall ? '墙' : picked ? '选' : ''}
                </text>
                {distances && !wall && (
                  <text x={x + CELL - 10} y={y + CELL - 10} textAnchor="end" fontSize="12"
                    className="fill-text-secondary" pointerEvents="none">
                    {distance === undefined ? '未达' : distance}
                  </text>
                )}
              </g>
            )
          }),
        )}
      </svg>
      <p className="mt-2 text-[11px] leading-5 text-text-muted">
        起 = 起点，终 = 出口，墙 = 障碍，选 = 你的预测；当前出队的格子用加粗描边标记。
        {interactive && ` 点击或聚焦后按回车可${toggleLabel}。`}
      </p>
      {queue.length > 0 && (
        <p className="mt-1 break-words text-[11px] leading-5 text-text-secondary">
          队列：{queue.map(cellLabel).join(' → ')}
        </p>
      )}
    </div>
  )
}

/** Static companion figure: the same run grouped by distance. */
export function LayerDiagram({ run }: { run: MazeRun }) {
  const layers = new Map<number, string[]>()
  for (const [key, distance] of Object.entries(run.distances)) {
    layers.set(distance, [...(layers.get(distance) ?? []), key])
  }
  const ordered = [...layers.entries()].sort((a, b) => a[0] - b[0])
  return (
    <figure className="rounded-card border border-border bg-surface-soft p-3">
      <figcaption className="text-meta font-medium text-text-primary">队列先处理浅层</figcaption>
      <div className="mt-2 space-y-1.5">
        {ordered.map(([distance, keys]) => (
          <div key={distance} className="flex flex-wrap items-baseline gap-2 text-[11px]">
            <span className="w-14 shrink-0 tabular-nums text-text-muted">距离 {distance}</span>
            {keys.map(key => (
              <span key={key} className="rounded-full border border-border bg-surface px-2 py-0.5 text-text-secondary">
                ({key})
              </span>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-text-muted">
        距离小的格子先出队；每个格子第一次被发现时就确定了距离。
      </p>
    </figure>
  )
}

export interface WeightedFigureNode { id: string; x: number; y: number }
export interface WeightedFigureEdge { from: string; to: string; cost: number; labelX: number; labelY: number }

const DEFAULT_NODES: readonly WeightedFigureNode[] = [
  { id: 'A', x: 38, y: 110 }, { id: 'B', x: 260, y: 44 }, { id: 'C', x: 260, y: 186 },
]
const DEFAULT_EDGES: readonly WeightedFigureEdge[] = [
  { from: 'A', to: 'B', cost: 10, labelX: 150, labelY: 66 },
  { from: 'A', to: 'C', cost: 1, labelX: 142, labelY: 156 },
  { from: 'C', to: 'B', cost: 1, labelX: 282, labelY: 128 },
]

export function WeightedDiagram({
  nodes = DEFAULT_NODES, edges = DEFAULT_EDGES, label = '有向图：A 到 B 直达代价 10；A 到 C 代价 1，C 到 B 代价 1。',
}: { nodes?: readonly WeightedFigureNode[]; edges?: readonly WeightedFigureEdge[]; label?: string } = {}) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  return (
    <svg viewBox="0 0 320 220" role="img" aria-label={label}
      className="block h-auto w-full max-w-[360px]">
      <defs>
        <marker id="teaching-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" className="fill-text-muted" />
        </marker>
      </defs>
      {edges.map(edge => {
        const from = byId.get(edge.from)
        const to = byId.get(edge.to)
        if (!from || !to) return null
        const dx = to.x - from.x
        const dy = to.y - from.y
        const length = Math.hypot(dx, dy) || 1
        const ux = dx / length
        const uy = dy / length
        return (
          <g key={`${edge.from}-${edge.to}`}>
            <line x1={from.x + ux * 24} y1={from.y + uy * 24} x2={to.x - ux * 24} y2={to.y - uy * 24} className="stroke-text-muted" strokeWidth="1.5" markerEnd="url(#teaching-arrow)" />
            <text x={edge.labelX} y={edge.labelY} textAnchor="middle" fontSize="12" className="fill-text-secondary">{edge.cost}</text>
          </g>
        )
      })}
      {nodes.map(node => (
        <g key={node.id}>
          <circle cx={node.x} cy={node.y} r="22" className="fill-surface stroke-line-300" strokeWidth="2" />
          <text x={node.x} y={node.y + 5} textAnchor="middle" fontSize="15" fontWeight="600" className="fill-text-primary">{node.id}</text>
        </g>
      ))}
    </svg>
  )
}

export function RoundRobinTimeline({ run, title }: { run: RoundRobinRun; title: string }) {
  const [activeIndex, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const slice = run.slices[activeIndex]
  const snapshot = run.snapshots[activeIndex]
  const summary = `时间片 ${run.quantum}，总时间 ${run.totalTime}，切换 ${run.switches} 次`
  return (
    <div className="min-w-0">
      <p className="text-meta font-medium text-text-primary">{title}</p>
      <p className="mt-0.5 text-[11px] tabular-nums text-text-secondary">{summary}；切换成本记为 0。</p>
      <div role="img" aria-label={summary}
        className="mt-2 flex w-full overflow-hidden rounded-md border border-border">
        {run.slices.map((slice, index) => (
          <span
            key={`${slice.id ?? 'idle'}-${slice.start}-${index}`}
            style={{
              flexGrow: Math.max(1, slice.end - slice.start),
              backgroundColor: slice.id === null
                ? 'rgb(var(--surface-muted-rgb))'
                : `rgb(var(--accent-rgb) / ${0.12 + (slice.id.charCodeAt(0) % 4) * 0.05})`,
            }}
            className={`flex min-w-0 items-center justify-center overflow-hidden border-r border-border px-0.5 py-2 text-[11px] last:border-r-0 ${index === activeIndex ? 'font-semibold ring-2 ring-inset ring-accent' : ''}`}
          >
            <span className="truncate">{slice.id ?? '空闲'}</span>
            <span className="sr-only"> {slice.start} 到 {slice.end}</span>
          </span>
        ))}
      </div>
      <StepControls index={activeIndex} total={run.snapshots.length} playing={playing} onIndexChange={setIndex} onPlayingChange={setPlaying} label={`${title}步进`} className="mt-2" />
      <p aria-live={playing ? 'off' : 'polite'} className="mt-2 break-words text-[11px] leading-5 text-text-secondary">
        <span className="tabular-nums text-text-muted">t={snapshot.time}</span>{' '}当前片段：{formatSlice(slice)}；就绪队列：{snapshot.ready.join(' → ') || '空'}
      </p>
    </div>
  )
}

export function DefinitionRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <dt className="text-[11px] text-text-muted">{label}</dt>
      <dd className="text-[11px] text-text-secondary">{children}</dd>
    </div>
  )
}
