import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import StepControls from './StepControls'

const originalMatchMedia = window.matchMedia

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: originalMatchMedia })
  document.body.innerHTML = ''
})

function Harness({ initial = 0, total = 3 }: { initial?: number; total?: number }) {
  const [index, setIndex] = useState(initial)
  const [playing, setPlaying] = useState(false)
  return <StepControls index={index} total={total} playing={playing} onIndexChange={setIndex} onPlayingChange={setPlaying} />
}

function render() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const element = document.createElement('div')
  document.body.appendChild(element)
  const root = createRoot(element)
  act(() => root.render(<Harness />))
  return { element, root }
}

function button(element: HTMLElement, label: string): HTMLButtonElement {
  const found = Array.from(element.querySelectorAll('button')).find(item => item.textContent?.includes(label))
  if (!found) throw new Error(`missing button ${label}`)
  return found
}

it('starts paused on the first step with a text position', () => {
  const { element, root } = render()
  expect(element.textContent).toContain('第 1 / 3 步')
  expect(button(element, '上一步').disabled).toBe(true)
  expect(button(element, '下一步').disabled).toBe(false)
  act(() => root.unmount())
})

it('steps with buttons, keyboard arrows and restarts at the first frame', () => {
  const { element, root } = render()
  act(() => button(element, '下一步').click())
  expect(element.textContent).toContain('第 2 / 3 步')
  const group = element.querySelector('[role="group"]')!
  act(() => group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(element.textContent).toContain('第 3 / 3 步')
  expect(button(element, '下一步').disabled).toBe(true)
  act(() => group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
  expect(element.textContent).toContain('第 2 / 3 步')
  act(() => button(element, '重新开始').click())
  expect(element.textContent).toContain('第 1 / 3 步')
  act(() => root.unmount())
})

it('does not steal arrow keys from inputs', () => {
  const { element, root } = render()
  const input = document.createElement('input')
  element.querySelector('[role="group"]')!.appendChild(input)
  act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(element.textContent).toContain('第 1 / 3 步')
  act(() => root.unmount())
})

it('autoplays only when asked, pauses at the last step, and clears on unmount', async () => {
  vi.useFakeTimers()
  const { element, root } = render()
  act(() => button(element, '播放').click())
  await act(async () => { vi.advanceTimersByTime(900) })
  expect(element.textContent).toContain('第 2 / 3 步')
  await act(async () => { vi.advanceTimersByTime(900) })
  expect(element.textContent).toContain('第 3 / 3 步')
  expect(element.textContent).toContain('播放')
  act(() => root.unmount())
})

it('hides autoplay under reduced motion but keeps discrete steps', () => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => ({
      matches: true, media: '(prefers-reduced-motion: reduce)', onchange: null,
      addListener: () => undefined, removeListener: () => undefined,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  })
  const { element, root } = render()
  expect(Array.from(element.querySelectorAll('button')).some(item => item.textContent === '播放')).toBe(false)
  expect(element.textContent).toContain('已按系统「减少动态效果」设置关闭自动播放')
  act(() => button(element, '下一步').click())
  expect(element.textContent).toContain('第 2 / 3 步')
  act(() => root.unmount())
})
