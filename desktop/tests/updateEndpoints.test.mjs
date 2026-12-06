import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { startDesktopServer } from '../server.mjs'

test('exposes update status and checks on demand with loopback origin only', async () => {
  const states = []
  const checker = {
    status: () => ({ state: states[states.length - 1] ?? 'idle', currentVersion: '0.2.8' }),
    check: async () => { states.push('ready'); return checker.status() },
    apply: async () => '/tmp/algocoach-updates/AlgoCoach-0.2.9-arm64.dmg',
  }
  const desktop = await startDesktopServer({ updateChecker: checker })
  try {
    const base = desktop.url
    const initial = await (await fetch(`${base}/api/desktop/updates`, { headers: { origin: base } })).json()
    assert.equal(initial.state, 'idle')
    assert.equal(initial.currentVersion, '0.2.8')

    const checked = await (await fetch(`${base}/api/desktop/updates`, { method: 'POST', headers: { origin: base } })).json()
    assert.equal(checked.state, 'ready')

    const applied = await fetch(`${base}/api/desktop/updates/apply`, { method: 'POST', headers: { origin: base } })
    assert.equal(applied.status, 200)

    // A cross-origin page must not be able to trigger a check or apply.
    assert.equal(await fetch(`${base}/api/desktop/updates`, { method: 'POST', headers: { origin: 'https://other.example' } }).then(r => r.status), 403)
    assert.equal(await fetch(`${base}/api/desktop/updates/apply`, { method: 'POST', headers: { origin: 'https://other.example' } }).then(r => r.status), 403)
    // Non-loopback host header (DNS rebinding) is refused. fetch() ignores a
    // overridden Host header, so send the request through http.request.
    const rebinding = await new Promise(resolve => {
      const req = request(`${base}/api/desktop/updates`, { headers: { host: `attacker.example:${desktop.port}` } },
        response => { response.resume(); resolve(response.statusCode) })
      req.on('error', error => resolve(Number(error?.code === 'ERR_INVALID_ARG_VALUE' ? 403 : 0)))
      req.end()
    })
    assert.equal(rebinding, 403)
  } finally {
    await desktop.close()
  }
})

test('reports checker failures and rejects unknown methods', async () => {
  const failing = {
    status: () => ({ state: 'error' }),
    check: async () => failing.status(),
    apply: async () => { throw new Error('没有已下载的更新') },
  }
  const desktop = await startDesktopServer({ updateChecker: failing })
  try {
    const base = desktop.url
    const checked = await fetch(`${base}/api/desktop/updates`, { method: 'POST', headers: { origin: base } })
    assert.equal(checked.status, 503)

    const apply = await fetch(`${base}/api/desktop/updates/apply`, { method: 'POST', headers: { origin: base } })
    assert.equal(apply.status, 503)
    assert.deepEqual(await apply.json(), { message: '没有已下载的更新' })

    const method = await fetch(`${base}/api/desktop/updates`, { method: 'PUT', headers: { origin: base } })
    assert.equal(method.status, 405)
  } finally {
    await desktop.close()
  }
})

test('update endpoints are absent when no checker is wired', async () => {
  const desktop = await startDesktopServer({})
  try {
    assert.equal((await fetch(`${desktop.url}/api/desktop/updates`)).status, 404)
    assert.equal((await fetch(`${desktop.url}/api/desktop/updates/apply`)).status, 404)
  } finally {
    await desktop.close()
  }
})
