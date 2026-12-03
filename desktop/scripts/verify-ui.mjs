// Drive the packaged Electron app through every route and core local workflow.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const isMac = process.platform === 'darwin'
const binary = process.env.ALGOCOACH_DESKTOP_BINARY ?? (isMac
  ? `./dist/mac${process.arch === 'arm64' ? '-arm64' : ''}/算法练习室.app/Contents/MacOS/算法练习室`
  : './dist/linux-unpacked/algo-coach-desktop')
const profile = await mkdtemp(join(tmpdir(), 'algocoach-ui-audit-'))
const screenshots = await mkdtemp(join(tmpdir(), 'algocoach-ui-screens-'))
const origin = 'http://127.0.0.1:18765'
const port = await (async () => {
  const server = createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const value = server.address().port
  await new Promise(resolve => server.close(resolve))
  return value
})()
const options = { env: { ...process.env, ALGOCOACH_CRONS_ENABLED: 'false', REME_VECTOR_ENABLED: 'false' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true }
const child = isMac
  ? spawn(binary, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`], options)
  : spawn('xvfb-run', ['-a', binary, '--no-sandbox', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`], options)
let log = ''
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log = (log + data.toString()).slice(-30000) })
const closed = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })))

async function waitFor(expression, label, timeout = 20000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(`应用提前退出：${label}\n${log}`)
    try { if (await evaluate(expression)) return } catch { /* page is navigating */ }
    await delay(100)
  }
  let state = ''
  try { state = await evaluate(`JSON.stringify({ href: location.href, text: document.body?.innerText?.slice(0, 300) })`) } catch { /* detached */ }
  throw new Error(`等待超时：${label}${state ? `\n${state}` : ''}`)
}
let ws, nextId = 0
const pending = new Map()
const consoleErrors = []
async function evaluate(expression) {
  const id = ++nextId
  const result = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }))
    setTimeout(() => { if (pending.delete(id)) reject(new Error('CDP evaluate timed out')) }, 10000).unref()
  })
  const details = result.result
  if (details?.exceptionDetails) throw new Error(details.exceptionDetails.text)
  return details?.result?.value
}
function button(text) {
  const label = JSON.stringify(text)
  return `Array.from(document.querySelectorAll('button')).find(node => node.textContent?.includes(${label}))`
}
function link(path) {
  return `document.querySelector('a[href=${JSON.stringify(path)}]')`
}
async function go(path, expected, { click = true } = {}) {
  if (click) await evaluate(`(() => { const anchor = ${link(path)}; if (anchor) { anchor.click(); return true } const item = ${button(expected)}; if (item) { item.click(); return true } return false })()`)
  await evaluate(`(() => { if (location.pathname !== ${JSON.stringify(path)}) { history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate')) } return true })()`)
  await waitFor(`location.pathname === ${JSON.stringify(path)}`, path)
  await waitFor(`document.body.innerText.includes(${JSON.stringify(expected)})`, `${path} 内容`)
}
async function clickText(text, label = text) {
  await waitFor(`!!${button(text)}`, `按钮 ${label}`)
  await evaluate(`${button(text)}.click()`)
}
async function type(selector, value) {
  await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return false; node.focus(); const setter = Object.getOwnPropertyDescriptor(node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set; setter.call(node, ${JSON.stringify(value)}); node.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
}
async function select(selector, value) {
  await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(node, ${JSON.stringify(value)}); node.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
}
async function screenshot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  await writeFile(join(screenshots, `${name}.png`), Buffer.from(data, 'base64'))
}
async function send(method, params = {}) {
  const id = ++nextId
  const result = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
    setTimeout(() => { if (pending.delete(id)) reject(new Error(`CDP ${method} timed out`)) }, 10000).unref()
  })
  if (result.error) throw new Error(`${method}: ${result.error.message}`)
  return result.result ?? result
}
async function assertNoOverflow(label) {
  const overflow = await evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`)
  assert(overflow <= 1, `${label} 横向溢出 ${overflow}px`)
}
try {
  const deadline = Date.now() + 90000
  let target
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(`应用提前退出\n${log}`)
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json`)
      target = response.ok ? (await response.json()).find(item => item.type === 'page' && item.url.startsWith(origin)) : undefined
      if (target) break
    } catch { /* starting */ }
    await delay(200)
  }
  if (!target) throw new Error(`应用没有打开窗口\n${log}`)
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      consoleErrors.push(message.params.args.map(arg => arg.value ?? arg.description).join(' '))
    }
    if (message.method === 'Runtime.exceptionThrown') consoleErrors.push(message.params.exceptionDetails.text)
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    entry.resolve(message)
  }
  await send('Runtime.enable')
  await send('Log.enable')
  await waitFor(`location.pathname === '/home' && !!${button('查看记录')}`, '学习首页', 60000)

  const routes = [
    ['/home', '直接选题'],
    ['/learning/guided', '学习路径'],
    ['/workspace', '本地练习本'],
    ['/progress', '刷题进度'],
    ['/knowledge', '知识库'],
    ['/knowledge/graph', '知识图谱'],
    ['/notebook', '学习笔记'],
    ['/settings', '模型 Provider'],
  ]
  for (const [path, expected] of routes) {
    await go(path, expected)
    await assertNoOverflow(path)
    await screenshot(path.replaceAll('/', '_'))
  }
  // Check both Home links by clicking them, not by forcing the destination URL.
  await go('/home', '直接选题')
  await clickText('打开引导')
  await waitFor(`location.pathname === '/learning/guided' && document.body.innerText.includes('学习路径')`, '引导式学习')
  await go('/home', '直接选题')
  await clickText('查看记录')
  // Dashboard and its three learning modes.
  await waitFor(`location.pathname === '/learning/dashboard'`, '学习记录')
  for (const label of ['自学模式', '竞赛冲刺', '维护复习']) {
    await clickText(label, `模式 ${label}`)
    await waitFor(`${button(label)}.getAttribute('aria-pressed') === 'true'`, `模式 ${label}`)
  }
  await clickText('自学模式', '恢复自学模式')
  await waitFor(`${button('自学模式')}.getAttribute('aria-pressed') === 'true'`, '恢复自学模式')
  await screenshot('learning-dashboard')

  // Local Python practice through FOCUS and REVIEW.
  await clickText('打开编码练习')
  await waitFor(`location.pathname === '/workspace'`, '编码练习')
  await select('select[aria-label="编程语言"]', 'python3')
  await clickText('开始做题')
  await waitFor(`!!document.querySelector('[aria-label="代码编辑器"]')`, '编辑器')
  await waitFor(`!!document.querySelector('[role="timer"]')`, '专注计时')
  assert.equal(await evaluate(`!document.querySelector('[data-workspace-panel="chat"]').getClientRects().length`), true, 'FOCUS 未隐藏教练')
  const runSample = async (code, expected) => {
    await evaluate(`document.querySelector('[aria-label="代码编辑器"]').focus()`)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: isMac ? 4 : 2 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: isMac ? 4 : 2 })
    await send('Input.insertText', { text: code })
    await evaluate(`document.querySelector('button[aria-label="运行"]').click()`)
    await waitFor(`document.body.innerText.includes(${JSON.stringify(expected)})`, expected)
  }
  await runSample('def two_sum(nums, target):\n    return []', '样例未通过')
  await runSample('def two_sum(nums, target):\n    return [0, 1]', '样例通过')
  assert.equal(await evaluate(`document.querySelector('button[aria-label="提交"]').disabled`), true, '离线题目的在线提交应禁用')
  await clickText('结束专注')
  await waitFor(`document.body.innerText.includes('复盘')`, '复盘界面')
  await screenshot('workspace-review')

  // Notebook create, save, and reopen.
  await go('/notebook', '学习笔记')
  await clickText('新建笔记')
  await type('input[aria-label="笔记标题"]', '二分边界笔记')
  await type('input[aria-label="笔记标签"]', '二分、边界')
  await type('textarea[aria-label="笔记正文"]', '闭区间写法要保证每次收缩都不丢答案。')
  await clickText('保存笔记')
  await waitFor(`document.body.innerText.includes('笔记已保存')`, '保存笔记')
  await go('/progress', '刷题进度')
  await go('/notebook', '学习笔记')
  await waitFor(`document.body.innerText.includes('二分边界笔记')`, '笔记持久化')
  await clickText('二分边界笔记')
  await waitFor(`document.querySelector('textarea[aria-label="笔记正文"]').value.includes('闭区间')`, '笔记正文')
  await screenshot('notebook')

  // Provider key entry on the default local provider and a cloud preset.
  await go('/settings', '模型 Provider')
  await waitFor(`!!document.querySelector('input[aria-label="Provider API key"]')`, '默认 Provider 密钥输入')
  await send('Page.bringToFront')
  await send('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] })
  await evaluate(`navigator.clipboard.writeText('ui-clipboard-key')`)
  await evaluate(`(() => { const input = document.querySelector('input[aria-label="Provider API key"]'); input.focus(); input.select(); return true })()`)
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: isMac ? 4 : 2, commands: ['paste'] })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: isMac ? 4 : 2 })
  await waitFor(`document.querySelector('input[aria-label="Provider API key"]').value === 'ui-clipboard-key'`, '粘贴 Provider 密钥')
  await clickText('保存 Provider')
  await waitFor(`document.body.innerText.includes('Provider 已保存')`, '保存 Provider')
  await select('select[aria-label="模型 Provider 预设"]', 'anthropic')
  await waitFor(`document.querySelector('select[aria-label="模型 Provider 预设"]').value === 'anthropic'`, '切换 Provider')
  await type('input[aria-label="Provider API key"]', 'anthropic-ui-key')
  await clickText('保存 Provider')
  await waitFor(`!${button('保存 Provider')}`, '保存云端 Provider')
  assert.equal(await evaluate(`document.querySelector('input[aria-label="Provider API key"]').value`), 'anthropic-ui-key')
  // Restore the offline local provider for the remaining checks.
  await select('select[aria-label="模型 Provider 预设"]', 'ollama')
  await clickText('保存 Provider')
  await waitFor(`!${button('保存 Provider')}`, '恢复本地 Provider')
  await screenshot('settings-provider')
  await clickText('管理')
  await waitFor(`location.pathname === '/settings/platforms'`, '题库登录')
  await waitFor(`!!document.querySelector('textarea[aria-label="LeetCode Cookie"]')`, 'LeetCode Cookie 输入')
  await waitFor(`!!document.querySelector('textarea[aria-label="AcWing Cookie"]')`, 'AcWing Cookie 输入')
  await type('textarea[aria-label="LeetCode Cookie"]', 'placeholder-only')
  await waitFor(`!!${button('保存')}`, '题库保存按钮')
  await screenshot('platform-login')

  // Theme toggle and mobile route fit.
  await go('/settings', '模型 Provider')
  const before = await evaluate(`document.documentElement.classList.contains('dark')`)
  await evaluate(`document.querySelector('[aria-label="切换主题"]').click()`)
  await waitFor(`document.documentElement.classList.contains('dark') !== ${before}`, '主题切换')
  await evaluate(`document.querySelector('[aria-label="切换主题"]').click()`)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  for (const [path] of routes) {
    await evaluate(`(() => { history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate')); return true })()`)
    await waitFor(`location.pathname === ${JSON.stringify(path)}`, `mobile ${path}`)
    await assertNoOverflow(`mobile ${path}`)
  }
  await screenshot('mobile-settings')
  await send('Emulation.clearDeviceMetricsOverride')

  console.log(`UI audit passed: ${routes.length} routes, dashboard modes, FOCUS practice, notebook persistence, provider key lifecycle, platform login fields, theme and 390px layout`)
  console.log(`screenshots: ${screenshots}`)
  if (consoleErrors.length) console.log(`console errors (${consoleErrors.length}):\n${consoleErrors.join('\n')}`)
  ws.send(JSON.stringify({ id: ++nextId, method: 'Browser.close' }))
  const exited = await Promise.race([closed, delay(15000).then(() => null)])
  assert.deepEqual(exited, { code: 0, signal: null }, '应用未正常退出')
} catch (error) {
  console.error(log)
  throw error
} finally {
  ws?.close()
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    try { process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ }
    await closed
  }
  await rm(profile, { recursive: true, force: true })
}
