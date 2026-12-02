import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import KnowledgeBasePage from './KnowledgeBasePage'
import { agentService } from '@/services/agentService'
import type { KnowledgeStatus } from '@/types'

const status: KnowledgeStatus = {
  config: { provider: 'local', model: 'all-MiniLM-L6-v2', baseUrl: '', hasApiKey: false, dimensions: null },
  sources: [],
  indexedChunks: 0,
}

let root: Root
let element: HTMLDivElement

function renderPage() {
  return act(async () => root.render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <KnowledgeBasePage />
    </MemoryRouter>,
  ))
}

function jsonResponse(body: unknown, statusCode = 200): Response {
  return new Response(JSON.stringify(body), { status: statusCode, headers: { 'content-type': 'application/json' } })
}

function buttonWithText(text: string): HTMLButtonElement | undefined {
  return Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.includes(text))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(agentService, 'getKnowledgeStatus').mockResolvedValue(status)
  vi.spyOn(agentService, 'getMemoryPatterns').mockResolvedValue([])
  element = document.createElement('div')
  document.body.appendChild(element)
  root = createRoot(element)
})

afterEach(() => {
  act(() => root.unmount())
  element.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('knowledge page vector runtime', () => {
  it.each([
    ['a 404', new Response('', { status: 404 })],
    ['an HTML fallback', new Response('<!doctype html><html><body>frontend fallback</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    })],
  ])('keeps ordinary web behavior for %s', async (_label, response) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    await renderPage()

    await vi.waitFor(() => expect(element.textContent).toContain('Embedding 模型'))
    expect(agentService.getKnowledgeStatus).toHaveBeenCalledTimes(1)
    expect(element.textContent).not.toContain('安装知识库组件')
  })

  it('checks the runtime before the knowledge status and hides knowledge controls while missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ state: 'missing' })))
    await renderPage()

    await vi.waitFor(() => expect(element.textContent).toContain('安装知识库组件'))
    expect(agentService.getKnowledgeStatus).not.toHaveBeenCalled()
    expect(element.textContent).not.toContain('Embedding 模型')
    expect(element.textContent).not.toContain('源知识库')
    expect(element.textContent).toContain('个性化记忆点')
    expect(buttonWithText('掌握度图谱')).toBeDefined()
  })

  it('loads knowledge only when the desktop runtime is ready', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ state: 'ready' })))
    await renderPage()

    await vi.waitFor(() => expect(element.textContent).toContain('Embedding 模型'))
    expect(agentService.getKnowledgeStatus).toHaveBeenCalledTimes(1)
  })

  it('installs once, disables duplicate clicks, and polls until ready', async () => {
    vi.useFakeTimers()
    let resolveInstall!: (response: Response) => void
    const install = new Promise<Response>(resolve => { resolveInstall = resolve })
    let getCount = 0
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return install
      getCount += 1
      return Promise.resolve(jsonResponse({ state: getCount === 1 ? 'missing' : 'ready' }))
    })
    vi.stubGlobal('fetch', fetchMock)
    await renderPage()

    expect(buttonWithText('安装知识库组件')).toBeDefined()
    const installButton = buttonWithText('安装知识库组件')!
    act(() => installButton.click())

    expect(fetchMock.mock.calls.some(call => call[1]?.method === 'POST')).toBe(true)
    expect(installButton.disabled).toBe(true)
    installButton.click()
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(1)
    await act(async () => { resolveInstall(jsonResponse({ state: 'installing' })) })
    expect(element.textContent).toContain('正在安装知识库组件')
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(element.textContent).toContain('Embedding 模型')
    expect(agentService.getKnowledgeStatus).toHaveBeenCalledTimes(1)
  })

  it('retries a failed install with guidance', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ state: 'missing' })))
    const fetchMock = vi.mocked(window.fetch)
    fetchMock.mockResolvedValueOnce(jsonResponse({ state: 'missing' }))
    fetchMock.mockResolvedValueOnce(jsonResponse({ state: 'failed' }))
    await renderPage()

    await vi.waitFor(() => expect(element.textContent).toContain('安装知识库组件'))
    await act(async () => buttonWithText('安装知识库组件')!.click())

    await vi.waitFor(() => expect(element.textContent).toContain('知识库组件安装失败'))
    expect(buttonWithText('重试安装')).toBeDefined()
    expect(element.textContent).toContain('已保存的知识库内容不会丢失')
  })

  it('asks for an application restart without forcing it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ state: 'restart_required' })))
    await renderPage()

    await vi.waitFor(() => expect(element.textContent).toContain('请退出 AlgoCoach 后重新打开'))
    expect(agentService.getKnowledgeStatus).not.toHaveBeenCalled()
    expect(element.textContent).not.toContain('Embedding 模型')
    expect(buttonWithText('安装知识库组件')).toBeUndefined()
    expect(buttonWithText('重试安装')).toBeUndefined()
  })
})
