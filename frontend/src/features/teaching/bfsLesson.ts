/**
 * Fixed-grid BFS for the teaching lessons. The page renders exactly these
 * snapshots; it never runs a second traversal for the picture or the queue.
 */

export interface Cell {
  row: number
  col: number
}

export interface MazeInput {
  size: number
  start: Cell
  exit: Cell
  walls: Cell[]
}

export interface MazeSnapshot {
  index: number
  current: Cell | null
  /** Queue after this step's neighbours were appended. */
  queue: Cell[]
  /** Nodes first seen in this step. */
  discovered: Cell[]
  distances: Record<string, number>
  layer: number
  reachedExit: boolean
}

export interface MazeRun {
  steps: MazeSnapshot[]
  distances: Record<string, number>
  exitDistance: number | null
  reachable: boolean
}

/** Up, right, down, left — the order the lesson promises for equal inputs. */
export const MAZE_NEIGHBOUR_ORDER: ReadonlyArray<readonly [number, number]> = [
  [-1, 0], [0, 1], [1, 0], [0, -1],
]

export function cellKey(cell: Cell): string {
  return `${cell.row},${cell.col}`
}

export function cellLabel(cell: Cell): string {
  return `第 ${cell.row} 行第 ${cell.col} 列`
}

export function sameCell(a: Cell, b: Cell): boolean {
  return a.row === b.row && a.col === b.col
}

export function defaultMaze(): MazeInput {
  return { size: 3, start: { row: 1, col: 1 }, exit: { row: 3, col: 3 }, walls: [{ row: 2, col: 2 }] }
}

export function sameMaze(a: MazeInput, b: MazeInput): boolean {
  if (a.size !== b.size || !sameCell(a.start, b.start) || !sameCell(a.exit, b.exit)) return false
  if (a.walls.length !== b.walls.length) return false
  const walls = new Set(a.walls.map(cellKey))
  return b.walls.every(cell => walls.has(cellKey(cell)))
}

/** Toggles a wall; start and exit are structural and cannot become walls. */
export function toggleWall(maze: MazeInput, cell: Cell): MazeInput {
  if (sameCell(cell, maze.start) || sameCell(cell, maze.exit)) return maze
  if (cell.row < 1 || cell.row > maze.size || cell.col < 1 || cell.col > maze.size) return maze
  const exists = maze.walls.some(wall => sameCell(wall, cell))
  return {
    ...maze,
    walls: exists ? maze.walls.filter(wall => !sameCell(wall, cell)) : [...maze.walls, cell],
  }
}

export function isWall(maze: MazeInput, cell: Cell): boolean {
  return maze.walls.some(wall => sameCell(wall, cell))
}

export function runMaze(input: MazeInput): MazeRun {
  const distances: Record<string, number> = { [cellKey(input.start)]: 0 }
  const steps: MazeSnapshot[] = [{
    index: 0,
    current: null,
    queue: [{ ...input.start }],
    discovered: [{ ...input.start }],
    distances: { ...distances },
    layer: 0,
    reachedExit: false,
  }]
  const queue: Cell[] = [{ ...input.start }]
  while (queue.length) {
    const current = queue.shift()!
    const currentKey = cellKey(current)
    const currentDistance = distances[currentKey]
    const discovered: Cell[] = []
    for (const [dr, dc] of MAZE_NEIGHBOUR_ORDER) {
      const next = { row: current.row + dr, col: current.col + dc }
      const key = cellKey(next)
      if (next.row < 1 || next.row > input.size || next.col < 1 || next.col > input.size) continue
      if (isWall(input, next) || distances[key] !== undefined) continue
      distances[key] = currentDistance + 1
      discovered.push(next)
      queue.push(next)
    }
    steps.push({
      index: steps.length,
      current,
      queue: queue.map(cell => ({ ...cell })),
      discovered,
      distances: { ...distances },
      layer: currentDistance,
      reachedExit: sameCell(current, input.exit),
    })
    if (sameCell(current, input.exit)) break
  }
  const exitDistance = distances[cellKey(input.exit)] ?? null
  return { steps, distances, exitDistance, reachable: exitDistance !== null }
}

/** Cell keys at exactly `distance`; the start has distance 0, so it never qualifies. */
export function cellsAtDistance(run: MazeRun, distance: number): string[] {
  return Object.entries(run.distances)
    .filter(([, value]) => value === distance)
    .map(([key]) => key)
    .sort()
}

export function normalizeCellKeys(values: readonly string[]): string[] {
  return [...new Set(values)].sort()
}

export function sameCellSet(a: readonly string[], b: readonly string[]): boolean {
  const left = normalizeCellKeys(a)
  const right = normalizeCellKeys(b)
  return left.length === right.length && left.every((key, index) => key === right[index])
}

// ─── Word transformation (hit → cog) ───

export const WORD_START = 'hit'
export const WORD_TARGET = 'cog'
export const WORD_LIST: readonly string[] = ['hit', 'hot', 'dot', 'dog', 'lot', 'log', 'cog']

export function singleLetterDifference(a: string, b: string): boolean {
  if (a.length !== b.length || a === b) return false
  let differences = 0
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) differences += 1
    if (differences > 1) return false
  }
  return differences === 1
}

export function wordNeighbours(word: string, words: readonly string[]): string[] {
  return words.filter(candidate => singleLetterDifference(word, candidate))
}

export function shortestWordDistance(
  start: string,
  target: string,
  words: readonly string[],
): number | null {
  if (!words.includes(start) || !words.includes(target)) return null
  const distance = new Map<string, number>([[start, 0]])
  const queue = [start]
  while (queue.length) {
    const current = queue.shift()!
    if (current === target) return distance.get(current)!
    for (const next of wordNeighbours(current, words)) {
      if (distance.has(next)) continue
      distance.set(next, distance.get(current)! + 1)
      queue.push(next)
    }
  }
  return null
}

/** Every shortest route, so the lesson can accept both legitimate answers. */
export function shortestWordRoutes(
  start: string,
  target: string,
  words: readonly string[],
): string[][] {
  const shortest = shortestWordDistance(start, target, words)
  if (shortest === null) return []
  const routes: string[][] = []
  const walk = (path: string[]) => {
    const current = path[path.length - 1]
    if (path.length - 1 === shortest) {
      if (current === target) routes.push(path)
      return
    }
    for (const next of wordNeighbours(current, words)) {
      if (path.includes(next)) continue
      const remaining = shortest - path.length
      if (shortestWordDistance(next, target, words) !== remaining) continue
      walk([...path, next])
    }
  }
  walk([start])
  return routes
}

export type WordRouteRejection = 'too-short' | 'endpoints' | 'unknown-word' | 'not-adjacent' | 'repeat'

export type WordRouteCheck =
  | { ok: true; length: number; shortest: number | null }
  | { ok: false; reason: WordRouteRejection }

/** Validates a candidate route against the word list and the one-letter rule. */
export function checkWordRoute(
  route: readonly string[],
  words: readonly string[] = WORD_LIST,
  start: string = WORD_START,
  target: string = WORD_TARGET,
): WordRouteCheck {
  if (route.length < 2) return { ok: false, reason: 'too-short' }
  if (route[0] !== start || route[route.length - 1] !== target) return { ok: false, reason: 'endpoints' }
  const seen = new Set<string>()
  for (let index = 0; index < route.length; index += 1) {
    const word = route[index]
    if (!words.includes(word)) return { ok: false, reason: 'unknown-word' }
    if (seen.has(word)) return { ok: false, reason: 'repeat' }
    seen.add(word)
    if (index > 0 && !singleLetterDifference(route[index - 1], word)) return { ok: false, reason: 'not-adjacent' }
  }
  return { ok: true, length: route.length - 1, shortest: shortestWordDistance(start, target, words) }
}

export function wordRouteRejectionLabel(reason: WordRouteRejection): string {
  switch (reason) {
    case 'too-short': return '路线至少要有起点和终点两个词。'
    case 'endpoints': return `路线必须从 ${WORD_START} 开始、到 ${WORD_TARGET} 结束。`
    case 'unknown-word': return '路线里出现了词表之外的词。'
    case 'not-adjacent': return '相邻两个词必须恰好相差一个字母。'
    case 'repeat': return '同一个词不能在路线里重复出现。'
  }
}

// ─── Weighted counterexample (A→B 10, A→C 1, C→B 1) ───

export interface WeightedEdge {
  from: string
  to: string
  cost: number
}

export const WEIGHTED_EDGES: readonly WeightedEdge[] = [
  { from: 'A', to: 'B', cost: 10 },
  { from: 'A', to: 'C', cost: 1 },
  { from: 'C', to: 'B', cost: 1 },
]

export interface WeightedFacts {
  directCost: number
  detourCost: number
  directEdges: number
  detourEdges: number
  minEdges: number
  minCost: number
  allPositive: boolean
  sameCost: boolean
}

/**
 * Enumerates the three fixed routes instead of pretending the example is a
 * general weighted shortest-path solver.
 */
export function weightedFacts(edges: readonly WeightedEdge[] = WEIGHTED_EDGES): WeightedFacts {
  const direct = edges.find(edge => edge.from === 'A' && edge.to === 'B')
  const first = edges.find(edge => edge.from === 'A' && edge.to === 'C')
  const second = edges.find(edge => edge.from === 'C' && edge.to === 'B')
  const directCost = direct?.cost ?? Number.POSITIVE_INFINITY
  const detourCost = (first?.cost ?? Number.POSITIVE_INFINITY) + (second?.cost ?? Number.POSITIVE_INFINITY)
  const costs = edges.map(edge => edge.cost)
  const directEdges = 1
  const detourEdges = 2
  return {
    directCost,
    detourCost,
    directEdges,
    detourEdges,
    minEdges: detourEdges < directEdges ? detourEdges : directEdges,
    minCost: Math.min(directCost, detourCost),
    allPositive: costs.every(cost => cost > 0),
    sameCost: new Set(costs).size === 1,
  }
}

