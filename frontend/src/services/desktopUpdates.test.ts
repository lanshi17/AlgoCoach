import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyDesktopUpdate, checkDesktopUpdate, probeDesktopUpdate } from './desktopUpdates'

function jsonResponse(body: unknown, statusCode = 200): Response {
  return new Response(JSON.stringify(body), { status: statusCode, headers: { 'content-type': 'application/json' } })
}

const ready = {
  state: 'ready',
  currentVersion: '0.2.8',
  latestVersion: '0.2.9',
  releaseUrl: 'https://github.com/lanshi17/AlgoCoach/releases/tag/v0.2.9',
  downloadPath: '/tmp/algocoach-updates/AlgoCoach-0.2.9-arm64.dmg',
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('probeDesktopUpdate', () => {
  it('returns the parsed status from the desktop endpoint', async () => {
    fetchMock.mockResolvedValue(jsonResponse(ready))
    const status = await probeDesktopUpdate()
    expect(fetchMock).toHaveBeenCalledWith('/api/desktop/updates', expect.objectContaining({ method: 'GET' }))
    expect(status).toEqual(ready)
  })

  it('reports an unsupported environment for a 404 or an HTML fallback', async () => {
    fetchMock.mockResolvedValue(new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } }))
    expect(await probeDesktopUpdate()).toBeNull()
    fetchMock.mockResolvedValue(new Response('', { status: 404 }))
    expect(await probeDesktopUpdate()).toBeNull()
  })

  it('treats a malformed body as unsupported rather than throwing', async () => {
    fetchMock.mockResolvedValue(new Response('not json', { status: 200 }))
    expect(await probeDesktopUpdate()).toBeNull()
  })
})

describe('checkDesktopUpdate', () => {
  it('posts to the endpoint and returns the status', async () => {
    fetchMock.mockResolvedValue(jsonResponse(ready))
    const status = await checkDesktopUpdate()
    expect(fetchMock).toHaveBeenCalledWith('/api/desktop/updates', expect.objectContaining({ method: 'POST' }))
    expect(status.state).toBe('ready')
  })

  it('surfaces a checker failure as an error', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ state: 'error' }, 503))
    await expect(checkDesktopUpdate()).rejects.toThrow('检查更新失败：503')
  })

  it('rejects an invalid status payload', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ state: 42 }))
    await expect(checkDesktopUpdate()).rejects.toThrow('无效的状态')
  })
})

describe('applyDesktopUpdate', () => {
  it('posts to the apply endpoint', async () => {
    fetchMock.mockResolvedValue(jsonResponse(ready))
    await applyDesktopUpdate()
    expect(fetchMock).toHaveBeenCalledWith('/api/desktop/updates/apply', expect.objectContaining({ method: 'POST' }))
  })

  it('reports a failed apply with the server message', async () => {
    fetchMock.mockResolvedValue(new Response('没有已下载的更新', { status: 503 }))
    await expect(applyDesktopUpdate()).rejects.toThrow('没有已下载的更新')
  })
})
