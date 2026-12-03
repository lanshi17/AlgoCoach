// Exercise a packaged Electron build without using the installed user profile.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const isMac = process.platform === 'darwin'
if (!isMac && process.platform !== 'linux') throw new Error('This smoke test requires macOS or Linux (xvfb-run)')
const binary = process.env.ALGOCOACH_DESKTOP_BINARY ?? (isMac
  ? `./dist/mac${process.arch === 'arm64' ? '-arm64' : ''}/算法练习室.app/Contents/MacOS/算法练习室`
  : './dist/linux-unpacked/algo-coach-desktop')
await access(binary)
const testDir = await mkdtemp(join(tmpdir(), 'algocoach-packaged-python-'))
const profile = join(testDir, 'profile')
const reservation = createServer()
await new Promise((resolve, reject) => { reservation.once('error', reject); reservation.listen(0, '127.0.0.1', resolve) })
const debugPort = reservation.address().port
await new Promise(resolve => reservation.close(resolve))
const args = [`--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`]
const options = {
  env: { ...process.env, ALGOCOACH_CRONS_ENABLED: 'false', REME_VECTOR_ENABLED: 'false' },
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
}
const child = isMac ? spawn(binary, args, options) : spawn('xvfb-run', ['-a', binary, '--no-sandbox', ...args], options)
let log = ''
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log = (log + data.toString()).slice(-30000) })
const closed = new Promise(resolve => {
  child.once('close', (code, signal) => resolve({ code, signal }))
  child.once('error', error => { log += `\n${error.message}` })
})
let ws
try {
  const deadline = Date.now() + 90000
  let page
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) throw new Error('Application exited before opening a window')
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json`)
      if (response.ok) page = (await response.json()).find(target => target.type === 'page')
      if (page) break
    } catch { /* still starting */ }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  if (!page) throw new Error(`Application did not open a window: ${log}`)
  await access(join(profile, 'data', 'algocoach.db'))
  await access(join(profile, 'data', 'agent.db'))
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let nextId = 0
  const pending = new Map()
  ws.onmessage = event => { const message = JSON.parse(event.data); if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id) } }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, message => message.error ? reject(new Error(message.error.message)) : message.result?.exceptionDetails ? reject(new Error(message.result.exceptionDetails.exception?.description)) : resolve(message.result))
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value
  const waitUntil = async expression => {
    for (let i = 0; i < 150; i++) {
      try { if (await evaluate(expression)) return } catch { /* initial navigation */ }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error(`UI did not reach expected state: ${expression}`)
  }
  const button = label => `[...document.querySelectorAll('button')].find(button => button.textContent.includes(${JSON.stringify(label)}))`
  // Exercise the actual new Home → Learning Records entry in the packaged app.
  await waitUntil(`location.pathname === '/home' && !!${button('查看记录')}`)
  await evaluate(`${button('查看记录')}.click()`)
  await waitUntil(`location.pathname === '/learning/dashboard'`)
  await waitUntil(`!!${button('打开编码练习')}`)
  await evaluate(`${button('打开编码练习')}.click()`)
  await waitUntil(`!!${button('开始做题')}`)
  await evaluate(`(()=>{const select=document.querySelector('select[aria-label="编程语言"]');select.value='python3';select.dispatchEvent(new Event('change',{bubbles:true}));${button('开始做题')}.click()})()`)
  await waitUntil(`!!document.querySelector('[aria-label="代码编辑器"]')`)
  assert.equal(await evaluate(`!!document.querySelector('[role="timer"]')`), true)
  assert.equal(await evaluate(`!document.querySelector('[data-workspace-panel="chat"]').getClientRects().length`), true)
  assert.equal(await evaluate(`document.querySelector('button[aria-label="提交"]').disabled`), true)
  const runSample = async (code, expected) => {
    await evaluate(`document.querySelector('[aria-label="代码编辑器"]').focus()`)
    const key = { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: isMac ? 4 : 2 }
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
    await send('Input.insertText', { text: code })
    await evaluate(`document.querySelector('button[aria-label="运行"]').click()`)
    await waitUntil(`document.body.innerText.includes(${JSON.stringify(expected)})`)
  }
  await runSample('def two_sum(nums, target):\n    return []', '样例未通过')
  await runSample('def two_sum(nums, target):\n    return [0, 1]', '样例通过')
  assert.equal(await evaluate(`document.querySelector('button[aria-label="提交"]').disabled`), true)
  // Closing the last window does not quit a macOS application. Browser.close
  // invokes Electron's normal quit lifecycle, like choosing Quit in the menu.
  ws.send(JSON.stringify({ id: ++nextId, method: isMac ? 'Browser.close' : 'Page.close' }))
  const exited = await Promise.race([closed, new Promise(resolve => setTimeout(() => resolve(null), 15000).unref())])
  assert.deepEqual(exited, { code: 0, signal: null }, 'Application did not exit cleanly')
  assert.match(log, /Application shutdown complete/)
  assert.match(log, /HikariPool-1 - Shutdown completed/)
  console.log('packaged desktop verified: isolated profile, FOCUS, failed and passing Python samples, managed-service shutdown')
} catch (error) {
  console.error(log)
  throw error
} finally {
  ws?.close()
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    try { process.kill(-child.pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
    await closed
  }
  await rm(testDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
