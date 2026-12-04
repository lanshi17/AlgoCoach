import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workspaceStorageKey } from '@/services/deepTutorCapabilities'
import { readLastRoute } from '@/services/lastRoute'
import { LastRouteRedirect, RememberLastRoute } from './RouteMemory'

function ProbeRoutes() {
  return (
    <>
      <RememberLastRoute />
      <Routes>
        <Route path="/" element={<LastRouteRedirect />} />
        <Route path="/home" element={<div>学习首页</div>} />
        <Route path="/progress" element={<div>进度页</div>} />
        <Route path="*" element={<div>未知页</div>} />
      </Routes>
    </>
  )
}

async function renderAt(entry: string) {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[entry]}><ProbeRoutes /></MemoryRouter>)
  })
  return { element, root }
}

const storedRoute = () => window.localStorage.getItem(workspaceStorageKey('algocoach.lastRoute'))

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
  document.body.innerHTML = ''
})

it('resumes the last visited page from the root path', async () => {
  window.localStorage.setItem(workspaceStorageKey('algocoach.lastRoute'), '/progress')
  const { element, root } = await renderAt('/')
  expect(element.textContent).toBe('进度页')
  await act(async () => root.unmount())
  element.remove()
})

it('falls back to the home page without a usable record', async () => {
  const { element, root } = await renderAt('/')
  expect(element.textContent).toBe('学习首页')
  expect(readLastRoute()).toBe('/home')
  await act(async () => root.unmount())
  element.remove()
})

it('records every non-root page for the next launch', async () => {
  const { element, root } = await renderAt('/progress')
  expect(readLastRoute()).toBe('/progress')
  expect(storedRoute()).toBe('/progress')
  await act(async () => root.unmount())
  element.remove()
})

it('ignores protocol-relative and empty route values', async () => {
  window.localStorage.setItem(workspaceStorageKey('algocoach.lastRoute'), '//evil.example')
  const { element, root } = await renderAt('/')
  expect(element.textContent).toBe('学习首页')
  await act(async () => root.unmount())
  element.remove()
})
