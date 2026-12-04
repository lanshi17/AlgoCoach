import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { leetcodeService } from '@/services/leetcodeService'
import { GUIDED_CODE_TEMPLATES } from '@/services/guidedCodeTemplates'
import { readProblemSearchHistory } from '@/services/problemSearchHistory'
import { readProblemListScroll } from '@/services/problemListScroll'
import type { Problem } from '@/types'
import GuidedLeetCodePanel from './GuidedLeetCodePanel'

const problem: Problem = {
  id: '704', platform: 'LEETCODE', platformId: 'binary-search', title: 'Binary Search',
  titleCn: '二分查找', difficulty: 'EASY', contentHtml: '', topics: ['二分查找'], sampleTestCases: 'nums = [-1,0,3,5,9,12]\ntarget = 9',
  codeSnippets: [{ lang: 'python3', code: 'def search(nums, target):\n    pass\n' }],
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.localStorage.clear()
  document.body.innerHTML = ''
})

describe('guided LeetCode practice', () => {
  it('loads problems only after opening, binds a snippet, then runs and submits', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const listProblems = vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [problem], total: 1, pageSize: 50 })
    const getProblem = vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(problem)
    const runTests = vi.spyOn(leetcodeService, 'runTests').mockResolvedValue({
      total_correct: 1, total_testcases: 1, status_msg: 'Accepted',
    })
    const submit = vi.spyOn(leetcodeService, 'submit').mockResolvedValue({
      id: '1', status: 'ACCEPTED', runtimeMs: 12, memoryMb: 8, passedTests: 1, totalTests: 1,
      errorMessage: null, durationSec: 5,
    })
    const onReplaceCode = vi.fn()
    const onAccepted = vi.fn()

    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(
        <GuidedLeetCodePanel sessionId="lesson-1" stageId="code" topic="二分查找" language="python3"
          code={GUIDED_CODE_TEMPLATES.python3} startedAt={Date.now() - 5000}
          onReplaceCode={onReplaceCode} onAccepted={onAccepted} />,
      )
    })
    expect(listProblems).not.toHaveBeenCalled()

    await act(async () => {
      element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!.click()
      await Promise.resolve()
    })
    expect(listProblems).toHaveBeenCalledWith(expect.objectContaining({ topicSlugs: ['binary-search'] }))

    const option = Array.from(element.querySelectorAll<HTMLButtonElement>('[role="option"]'))
      .find(button => button.textContent?.includes('二分查找'))!
    await act(async () => {
      option.click()
      await Promise.resolve()
    })
    expect(getProblem).toHaveBeenCalledWith('binary-search')
    expect(onReplaceCode).toHaveBeenCalledWith('def search(nums, target):\n    pass\n')

    await act(async () => {
      Array.from(element.querySelectorAll<HTMLButtonElement>('button'))
        .find(button => button.textContent?.includes('运行样例'))!.click()
      await Promise.resolve()
    })
    expect(runTests).toHaveBeenCalledWith('binary-search', GUIDED_CODE_TEMPLATES.python3, 'python3', problem.sampleTestCases)
    expect(element.textContent).toContain('1/1 样例通过')

    await act(async () => {
      Array.from(element.querySelectorAll<HTMLButtonElement>('button'))
        .find(button => button.textContent?.includes('提交 LeetCode'))!.click()
      await Promise.resolve()
    })
    expect(submit).toHaveBeenCalledWith(
      'binary-search', GUIDED_CODE_TEMPLATES.python3, 'python3', expect.any(Number),
    )
    expect(onAccepted).toHaveBeenCalledWith(problem)
    expect(element.textContent).toContain('ACCEPTED')

    await act(async () => root.unmount())
    element.remove()
  })

  it('keeps a custom draft when the replacement confirmation is cancelled', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [problem], total: 1, pageSize: 50 })
    vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(problem)
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const onReplaceCode = vi.fn()
    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(
        <GuidedLeetCodePanel sessionId="lesson-1" stageId="code" topic="二分查找" language="python3"
          code="print('custom')" startedAt={Date.now()}
          onReplaceCode={onReplaceCode} onAccepted={vi.fn()} />,
      )
    })
    await act(async () => {
      element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!.click()
      await Promise.resolve()
    })
    const option = Array.from(element.querySelectorAll<HTMLButtonElement>('[role="option"]'))
      .find(button => button.textContent?.includes('二分查找'))!
    await act(async () => {
      option.click()
      await Promise.resolve()
    })
    expect(confirm).toHaveBeenCalled()
    expect(onReplaceCode).not.toHaveBeenCalled()
    expect(element.querySelector('a[href*="leetcode.cn/problems/"]')).toBeNull()
    await act(async () => root.unmount())
    element.remove()
  })

  it('shows a configuration hint when the problem list cannot be read', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(leetcodeService, 'listProblems').mockRejectedValue(new Error('401'))
    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(
        <GuidedLeetCodePanel sessionId="lesson-1" stageId="code" topic="二分查找" language="python3"
          code={GUIDED_CODE_TEMPLATES.python3} startedAt={Date.now()}
          onReplaceCode={vi.fn()} onAccepted={vi.fn()} />,
      )
    })
    await act(async () => {
      element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!.click()
      await Promise.resolve()
    })
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('LeetCode Cookie')
    expect(element.querySelector('a[href="/settings/platforms"]')).not.toBeNull()
    await act(async () => root.unmount())
    element.remove()
  })
})

it('remembers filter keywords and re-applies them from the recent list', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [problem], total: 1, pageSize: 50 })
  const mount = async () => {
    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(
        <GuidedLeetCodePanel sessionId="lesson-1" stageId="code" topic="二分查找" language="python3"
          code={GUIDED_CODE_TEMPLATES.python3} startedAt={Date.now()}
          onReplaceCode={vi.fn()} onAccepted={vi.fn()} />,
      )
    })
    await act(async () => {
      const trigger = element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!
      if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click()
      await Promise.resolve()
    })
    return { element, root }
  }

  const firstMount = await mount()
  const input = firstMount.element.querySelector<HTMLInputElement>('input[aria-label="筛选 LeetCode 题目"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, ' 二分 ')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
  expect(readProblemSearchHistory()).toEqual(['二分'])
  expect(firstMount.element.querySelector('[aria-label="最近筛选"]')?.textContent).toContain('二分')
  await act(async () => firstMount.root.unmount())
  firstMount.element.remove()

  const secondMount = await mount()
  const chip = Array.from(secondMount.element.querySelectorAll<HTMLButtonElement>('[aria-label="最近筛选"] button'))
    .find(button => button.textContent === '二分')!
  await act(async () => { chip.click() })
  expect(secondMount.element.querySelector<HTMLInputElement>('input[aria-label="筛选 LeetCode 题目"]')!.value).toBe('二分')
  await act(async () => {
    secondMount.element.querySelector<HTMLButtonElement>('button[aria-label="清空筛选记录"]')!.click()
  })
  expect(readProblemSearchHistory()).toEqual([])
  expect(secondMount.element.querySelector('[aria-label="最近筛选"]')).toBeNull()
  await act(async () => secondMount.root.unmount())
  secondMount.element.remove()
})

it('remembers the problem list scroll position for the same topic and filter', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [problem], total: 1, pageSize: 50 })
  const mount = async () => {
    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(
        <GuidedLeetCodePanel sessionId="lesson-1" stageId="code" topic="二分查找" language="python3"
          code={GUIDED_CODE_TEMPLATES.python3} startedAt={Date.now()}
          onReplaceCode={vi.fn()} onAccepted={vi.fn()} />,
      )
    })
    await act(async () => {
      const trigger = element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!
      if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click()
      await Promise.resolve()
    })
    return { element, root }
  }

  const firstMount = await mount()
  const list = firstMount.element.querySelector<HTMLDivElement>('[aria-label="选择 LeetCode 题目"]')!
  await act(async () => {
    list.scrollTop = 120
    list.dispatchEvent(new Event('scroll', { bubbles: true }))
  })
  await act(async () => firstMount.root.unmount())
  firstMount.element.remove()
  expect(readProblemListScroll('guided')?.top).toBe(120)

  const secondMount = await mount()
  expect(secondMount.element.querySelector<HTMLDivElement>('[aria-label="选择 LeetCode 题目"]')!.scrollTop).toBe(120)
  const input = secondMount.element.querySelector<HTMLInputElement>('input[aria-label="筛选 LeetCode 题目"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '二分')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(secondMount.element.querySelector<HTMLDivElement>('[aria-label="选择 LeetCode 题目"]')!.scrollTop).toBe(0)
  await act(async () => secondMount.root.unmount())
  secondMount.element.remove()
})

it('remembers whether the practice picker was left expanded', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const listProblems = vi.spyOn(leetcodeService, 'listProblems')
    .mockResolvedValue({ problems: [problem], total: 1, pageSize: 50 })
  const mount = async () => {
    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(
        <GuidedLeetCodePanel sessionId="lesson-1" stageId="code" topic="二分查找" language="python3"
          code={GUIDED_CODE_TEMPLATES.python3} startedAt={Date.now()}
          onReplaceCode={vi.fn()} onAccepted={vi.fn()} />,
      )
      await Promise.resolve()
    })
    return { element, root }
  }

  const firstMount = await mount()
  expect(firstMount.element.querySelector('[aria-label="LeetCode 题目选择"]')).toBeNull()
  await act(async () => {
    firstMount.element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!.click()
    await Promise.resolve()
  })
  expect(firstMount.element.querySelector('[aria-label="LeetCode 题目选择"]')).not.toBeNull()
  await act(async () => firstMount.root.unmount())
  firstMount.element.remove()

  listProblems.mockClear()
  const secondMount = await mount()
  expect(secondMount.element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!.getAttribute('aria-expanded')).toBe('true')
  expect(secondMount.element.querySelector('[aria-label="LeetCode 题目选择"]')).not.toBeNull()
  expect(listProblems).toHaveBeenCalledTimes(1)
  await act(async () => secondMount.root.unmount())
  secondMount.element.remove()
})

it('restores the bound problem for the same lesson and stage', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(leetcodeService, 'listProblems').mockResolvedValue({ problems: [problem], total: 1, pageSize: 50 })
  const getProblem = vi.spyOn(leetcodeService, 'getProblem').mockResolvedValue(problem)
  const mount = async (sessionId: string, expand = true) => {
    const element = document.createElement('div')
    document.body.appendChild(element)
    const root = createRoot(element)
    await act(async () => {
      root.render(
        <GuidedLeetCodePanel sessionId={sessionId} stageId="code" topic="二分查找" language="python3"
          code={GUIDED_CODE_TEMPLATES.python3} startedAt={Date.now()}
          onReplaceCode={vi.fn()} onAccepted={vi.fn()} />,
      )
    })
    if (expand) {
      await act(async () => {
        const trigger = element.querySelector<HTMLButtonElement>('button[aria-label="LeetCode 实战"]')!
        if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click()
        await Promise.resolve()
      })
    }
    return { element, root }
  }

  const firstMount = await mount('lesson-1')
  const option = Array.from(firstMount.element.querySelectorAll<HTMLButtonElement>('[role="option"]'))
    .find(button => button.textContent?.includes('二分查找'))!
  await act(async () => {
    option.click()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(firstMount.element.querySelector('[aria-label="LeetCode 题目选择"]')).toBeNull()
  await act(async () => firstMount.root.unmount())
  firstMount.element.remove()

  const sameLesson = await mount('lesson-1', false)
  expect(sameLesson.element.textContent).toContain('更换')
  expect(sameLesson.element.querySelector('[aria-label="LeetCode 题目选择"]')).toBeNull()
  expect(getProblem).toHaveBeenCalledTimes(1)
  await act(async () => sameLesson.root.unmount())
  sameLesson.element.remove()

  const otherLesson = await mount('lesson-2', false)
  expect(otherLesson.element.textContent).not.toContain('更换')
  expect(otherLesson.element.textContent).toContain('可选：绑定真题后直接运行/提交')
  await act(async () => otherLesson.root.unmount())
  otherLesson.element.remove()
})
