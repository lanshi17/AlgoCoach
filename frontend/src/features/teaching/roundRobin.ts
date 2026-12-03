/**
 * Round-robin scheduling for the scheduling lesson. The lesson page renders
 * these slices and ready-queue snapshots; it never schedules a second time.
 */
export interface ProcessInput {
  id: string
  arrival: number
  burst: number
}

export interface ScheduleSlice {
  /** `null` marks an idle gap, not a process. */
  id: string | null
  start: number
  end: number
}

export interface ReadySnapshot {
  time: number
  running: string | null
  ready: string[]
}

export interface RoundRobinRun {
  quantum: number
  slices: ScheduleSlice[]
  snapshots: ReadySnapshot[]
  responseTimes: Record<string, number>
  finishTimes: Record<string, number>
  switches: number
  totalTime: number
}

export const MAX_PROCESSES = 8
export const MAX_ARRIVAL = 100
export const MAX_BURST = 50
export const MAX_QUANTUM = 50

export const FIXTURE_PROCESSES: readonly ProcessInput[] = [
  { id: 'A', arrival: 0, burst: 5 },
  { id: 'B', arrival: 1, burst: 3 },
  { id: 'C', arrival: 2, burst: 1 },
]

export function defaultProcesses(): ProcessInput[] {
  return FIXTURE_PROCESSES.map(process => ({ ...process }))
}

export function validateProcesses(
  processes: readonly ProcessInput[],
  quantum: number,
): string[] {
  const errors: string[] = []
  if (!Number.isInteger(quantum) || quantum < 1 || quantum > MAX_QUANTUM) {
    errors.push(`时间片必须是 1–${MAX_QUANTUM} 的整数。`)
  }
  if (processes.length === 0) errors.push('至少需要 1 个进程。')
  if (processes.length > MAX_PROCESSES) errors.push(`最多 ${MAX_PROCESSES} 个进程。`)
  const ids = new Set<string>()
  processes.forEach((process, index) => {
    const label = process.id.trim() || `第 ${index + 1} 行`
    if (!process.id.trim()) errors.push(`${label}：进程 ID 不能为空。`)
    else if (ids.has(process.id)) errors.push(`${label}：进程 ID 重复。`)
    ids.add(process.id)
    if (!Number.isInteger(process.arrival) || process.arrival < 0 || process.arrival > MAX_ARRIVAL) {
      errors.push(`${label}：到达时间必须是 0–${MAX_ARRIVAL} 的整数。`)
    }
    if (!Number.isInteger(process.burst) || process.burst < 1 || process.burst > MAX_BURST) {
      errors.push(`${label}：运行时间必须是 1–${MAX_BURST} 的整数。`)
    }
  })
  return errors
}

/** Parses `A 0 5` lines; every invalid line produces a message instead of a default. */
export function parseProcessLines(text: string): { processes: ProcessInput[]; errors: string[] } {
  const processes: ProcessInput[] = []
  const errors: string[] = []
  text.split('\n').forEach((line, index) => {
    const trimmed = line.trim()
    if (!trimmed) return
    const parts = trimmed.split(/[\s,，]+/)
    if (parts.length !== 3) {
      errors.push(`第 ${index + 1} 行：需要「进程 ID 到达时间 运行时间」三项。`)
      return
    }
    const [id, arrival, burst] = parts
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) {
      errors.push(`第 ${index + 1} 行：进程 ID 需以字母开头，只含字母、数字、_ 或 -。`)
      return
    }
    if (!/^\d+$/.test(arrival) || !/^\d+$/.test(burst)) {
      errors.push(`第 ${index + 1} 行：到达时间和运行时间必须是非负整数。`)
      return
    }
    processes.push({ id, arrival: Number(arrival), burst: Number(burst) })
  })
  return { processes, errors }
}

interface ProcessState extends ProcessInput {
  remaining: number
  inputIndex: number
}

export function runRoundRobin(processes: readonly ProcessInput[], quantum: number): RoundRobinRun {
  if (validateProcesses(processes, quantum).length) {
    throw new Error('调度输入不合法。')
  }
  const states: ProcessState[] = processes.map((process, inputIndex) => ({
    ...process, remaining: process.burst, inputIndex,
  }))
  const pending = [...states].sort((a, b) => a.arrival - b.arrival || a.inputIndex - b.inputIndex)
  const waiting: ProcessState[] = []
  const slices: ScheduleSlice[] = []
  const snapshots: ReadySnapshot[] = []
  const responseTimes: Record<string, number> = {}
  const finishTimes: Record<string, number> = {}
  let time = 0
  let pendingIndex = 0
  let finished = 0

  const enqueueArrivals = (until: number) => {
    const arrived: ProcessState[] = []
    while (pendingIndex < pending.length && pending[pendingIndex].arrival <= until) {
      arrived.push(pending[pendingIndex])
      pendingIndex += 1
    }
    return arrived
  }

  while (finished < states.length) {
    if (waiting.length === 0) {
      if (pendingIndex >= pending.length) break
      const nextArrival = pending[pendingIndex].arrival
      if (nextArrival > time) {
        slices.push({ id: null, start: time, end: nextArrival })
        snapshots.push({ time, running: null, ready: [] })
        time = nextArrival
      }
      waiting.push(...enqueueArrivals(time))
      continue
    }
    const current = waiting.shift()!
    if (responseTimes[current.id] === undefined) responseTimes[current.id] = time - current.arrival
    snapshots.push({ time, running: current.id, ready: waiting.map(process => process.id) })
    const run = Math.min(quantum, current.remaining)
    const start = time
    const end = start + run
    current.remaining -= run
    slices.push({ id: current.id, start, end })
    time = end
    const arrived = enqueueArrivals(end)
    // New arrivals join ahead of processes that were already waiting; the
    // interrupted process goes last. This is the order the lesson fixture uses.
    const requeued = current.remaining > 0 ? [current] : []
    waiting.splice(0, waiting.length, ...arrived, ...waiting, ...requeued)
    if (current.remaining === 0) {
      finished += 1
      finishTimes[current.id] = end
    }
  }

  let switches = 0
  let last: ScheduleSlice | null = null
  for (const slice of slices) {
    if (slice.id === null) continue
    if (last && last.end === slice.start && last.id !== slice.id) switches += 1
    last = slice
  }

  return {
    quantum,
    slices,
    snapshots,
    responseTimes,
    finishTimes,
    switches,
    totalTime: time,
  }
}

export function formatSlice(slice: ScheduleSlice): string {
  return slice.id === null ? `空闲 [${slice.start},${slice.end})` : `${slice.id}[${slice.start},${slice.end})`
}
