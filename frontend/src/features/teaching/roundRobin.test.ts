import { describe, expect, it } from 'vitest'
import {
  defaultProcesses, FIXTURE_PROCESSES, parseProcessLines, runRoundRobin, validateProcesses,
  type ProcessInput,
} from './roundRobin'

describe('round robin fixture A(0,5) B(1,3) C(2,1)', () => {
  it('matches the q=2 slices, response times and switch count', () => {
    const run = runRoundRobin(FIXTURE_PROCESSES, 2)
    expect(run.slices.map(slice => `${slice.id}[${slice.start},${slice.end})`)).toEqual([
      'A[0,2)', 'B[2,4)', 'C[4,5)', 'A[5,7)', 'B[7,8)', 'A[8,9)',
    ])
    expect(run.responseTimes).toEqual({ A: 0, B: 1, C: 2 })
    expect(run.finishTimes).toEqual({ A: 9, B: 8, C: 5 })
    expect(run.switches).toBe(5)
  })

  it('matches the q=4 slices, response times and switch count', () => {
    const run = runRoundRobin(FIXTURE_PROCESSES, 4)
    expect(run.slices.map(slice => `${slice.id}[${slice.start},${slice.end})`)).toEqual([
      'A[0,4)', 'B[4,7)', 'C[7,8)', 'A[8,9)',
    ])
    expect(run.responseTimes).toEqual({ A: 0, B: 3, C: 5 })
    expect(run.switches).toBe(3)
  })

  it('appends concurrent and later arrivals behind existing waiters', () => {
    const run = runRoundRobin([
      { id: 'A', arrival: 0, burst: 4 },
      { id: 'B', arrival: 0, burst: 1 },
      { id: 'C', arrival: 1, burst: 1 },
    ], 2)
    expect(run.slices.map(slice => `${slice.id}[${slice.start},${slice.end})`)).toEqual([
      'A[0,2)', 'B[2,3)', 'C[3,4)', 'A[4,6)',
    ])
    expect(run.snapshots[1]).toEqual({ time: 2, running: 'B', ready: ['C', 'A'] })
    expect(run.snapshots[2]).toEqual({ time: 3, running: 'C', ready: ['A'] })
  })

  it('reads the ready queue from the same snapshot as each slice', () => {
    const run = runRoundRobin(FIXTURE_PROCESSES, 2)
    expect(run.snapshots[0]).toEqual({ time: 0, running: 'A', ready: [] })
    expect(run.snapshots[1]).toEqual({ time: 2, running: 'B', ready: ['C', 'A'] })
    expect(run.snapshots[2]).toEqual({ time: 4, running: 'C', ready: ['A', 'B'] })
  })
})

describe('edge cases', () => {
  it('keeps idle gaps and does not count them as switches', () => {
    const processes: ProcessInput[] = [{ id: 'A', arrival: 3, burst: 2 }]
    const run = runRoundRobin(processes, 1)
    expect(run.slices[0]).toEqual({ id: null, start: 0, end: 3 })
    expect(run.slices.slice(1).map(slice => `${slice.id}[${slice.start},${slice.end})`)).toEqual(['A[3,4)', 'A[4,5)'])
    expect(run.switches).toBe(0)
    expect(run.responseTimes.A).toBe(0)
  })

  it('queues same-time arrivals in input order', () => {
    const processes: ProcessInput[] = [{ id: 'A', arrival: 0, burst: 1 }, { id: 'B', arrival: 0, burst: 1 }]
    const run = runRoundRobin(processes, 1)
    expect(run.slices.map(slice => slice.id)).toEqual(['A', 'B'])
    expect(run.switches).toBe(1)
  })

  it('queues an arrival exactly at the slice boundary', () => {
    const run = runRoundRobin([{ id: 'A', arrival: 0, burst: 2 }, { id: 'B', arrival: 2, burst: 1 }], 2)
    expect(run.slices).toEqual([{ id: 'A', start: 0, end: 2 }, { id: 'B', start: 2, end: 3 }])
    expect(run.responseTimes).toEqual({ A: 0, B: 0 })
    expect(run.switches).toBe(1)
  })

  it('handles a short process finishing inside its quantum', () => {
    const run = runRoundRobin([{ id: 'A', arrival: 0, burst: 1 }, { id: 'B', arrival: 0, burst: 5 }], 10)
    expect(run.slices).toEqual([{ id: 'A', start: 0, end: 1 }, { id: 'B', start: 1, end: 6 }])
    expect(run.switches).toBe(1)
  })

  it('rejects duplicate ids, empty sets and out-of-range numbers in place', () => {
    expect(validateProcesses([], 2)).toContain('至少需要 1 个进程。')
    expect(validateProcesses([{ id: 'A', arrival: 0, burst: 1 }, { id: 'A', arrival: 1, burst: 1 }], 2).join(' ')).toContain('进程 ID 重复')
    expect(validateProcesses([{ id: 'A', arrival: -1, burst: 0 }], 0).join(' ')).toContain('时间片必须是')
    expect(validateProcesses(defaultProcesses(), 2)).toEqual([])
  })

  it('parses process lines and reports malformed rows instead of defaulting', () => {
    expect(parseProcessLines('A 0 5\nB 1 3\nC 2 1')).toEqual({
      processes: [{ id: 'A', arrival: 0, burst: 5 }, { id: 'B', arrival: 1, burst: 3 }, { id: 'C', arrival: 2, burst: 1 }],
      errors: [],
    })
    const bad = parseProcessLines('A 0\n1 2 3\nC x 1')
    expect(bad.errors).toHaveLength(3)
    expect(bad.processes).toEqual([])
  })
})
