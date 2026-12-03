import { describe, expect, it } from 'vitest'
import {
  cellsAtDistance, checkWordRoute, defaultMaze, runMaze, sameCellSet, sameMaze,
  shortestWordDistance, shortestWordRoutes, toggleWall, weightedFacts, WORD_LIST,
} from './bfsLesson'

describe('grid BFS fixtures', () => {
  it('marks exactly the distance-2 cells and reaches the exit in 4 steps', () => {
    const run = runMaze(defaultMaze())
    expect(run.reachable).toBe(true)
    expect(run.exitDistance).toBe(4)
    expect(cellsAtDistance(run, 2)).toEqual(['1,3', '3,1'])
    expect(sameCellSet(['3,1', '1,3'], cellsAtDistance(run, 2))).toBe(true)
  })

  it('is deterministic when the same input is run again', () => {
    expect(runMaze(defaultMaze())).toEqual(runMaze(defaultMaze()))
  })

  it('starts with a snapshot and never enqueues the same cell twice', () => {
    const run = runMaze(defaultMaze())
    expect(run.steps[0]).toMatchObject({ current: null, queue: [{ row: 1, col: 1 }], layer: 0 })
    for (const step of run.steps) {
      const keys = step.queue.map(cell => `${cell.row},${cell.col}`)
      expect(new Set(keys).size).toBe(keys.length)
    }
    expect(run.steps.every(step => step.current === null || step.layer === run.distances[`${step.current.row},${step.current.col}`])).toBe(true)
  })

  it('reports an enclosed start as unreachable instead of distance 0', () => {
    const blocked = { ...defaultMaze(), walls: [{ row: 1, col: 2 }, { row: 2, col: 1 }] }
    const run = runMaze(blocked)
    expect(run.reachable).toBe(false)
    expect(run.exitDistance).toBeNull()
    expect(run.distances['3,3']).toBeUndefined()
  })

  it('toggles only non-structural walls and resets to the same input', () => {
    const maze = defaultMaze()
    expect(toggleWall(maze, maze.start)).toEqual(maze)
    expect(toggleWall(maze, maze.exit)).toEqual(maze)
    const toggled = toggleWall(maze, { row: 1, col: 2 })
    expect(toggled.walls).toContainEqual({ row: 1, col: 2 })
    expect(toggleWall(toggled, { row: 1, col: 2 })).toEqual(maze)
    expect(sameMaze(defaultMaze(), toggled)).toBe(false)
  })
})

describe('word transformation', () => {
  it('finds a shortest distance of 4 and both shortest routes', () => {
    expect(shortestWordDistance('hit', 'cog', WORD_LIST)).toBe(4)
    const routes = shortestWordRoutes('hit', 'cog', WORD_LIST).map(route => route.join('-')).sort()
    expect(routes).toEqual(['hit-hot-dot-dog-cog', 'hit-hot-lot-log-cog'])
  })

  it('accepts both shortest routes and rejects a longer legal route as shortest', () => {
    expect(checkWordRoute(['hit', 'hot', 'dot', 'dog', 'cog'])).toMatchObject({ ok: true, length: 4, shortest: 4 })
    expect(checkWordRoute(['hit', 'hot', 'lot', 'log', 'cog'])).toMatchObject({ ok: true, length: 4, shortest: 4 })
    expect(checkWordRoute(['hit', 'hot', 'dot', 'lot', 'log', 'cog'])).toMatchObject({ ok: true, length: 5, shortest: 4 })
  })

  it('distinguishes illegal routes from legal-but-long routes', () => {
    expect(checkWordRoute(['hit', 'dot', 'cog'])).toEqual({ ok: false, reason: 'not-adjacent' })
    expect(checkWordRoute(['hit', 'hot', 'zzz', 'cog'])).toEqual({ ok: false, reason: 'unknown-word' })
    expect(checkWordRoute(['hot', 'dot', 'cog'])).toEqual({ ok: false, reason: 'endpoints' })
    expect(shortestWordDistance('cog', 'dog', ['cog', 'dog', 'xyz'])).toBe(1)
    expect(shortestWordDistance('cog', 'xyz', ['cog', 'dog', 'xyz'])).toBeNull()
  })
})

it('computes the weighted counterexample from its edges', () => {
  expect(weightedFacts()).toMatchObject({
    directCost: 10,
    detourCost: 2,
    minEdges: 1,
    minCost: 2,
    allPositive: true,
    sameCost: false,
  })
})
