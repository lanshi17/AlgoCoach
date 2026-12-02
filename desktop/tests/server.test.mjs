import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { startDesktopServer } from '../server.mjs'

function send(url, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(url, { method, headers }, response => {
      response.resume()
      response.on('end', () => resolve(response.statusCode))
    })
    req.on('error', reject)
    req.end()
  })
}

test('desktop proxy accepts its own origin and rejects cross-site and rebinding requests', async () => {
  let calls = 0
  const forwardedOrigins = []
  const gateway = createServer((req, res) => { calls++; forwardedOrigins.push(req.headers.origin); res.end('ok') })
  await new Promise(resolve => gateway.listen(0, '127.0.0.1', resolve))
  const desktop = await startDesktopServer({ gatewayBaseUrl: `http://127.0.0.1:${gateway.address().port}` })
  try {
    const api = `${desktop.url}/api/test`
    assert.equal(await send(api), 200)
    assert.equal(await send(api, { method: 'POST', headers: { origin: desktop.url } }), 200)
    assert.equal(await send(api, { method: 'POST' }), 403)
    assert.equal(await send(api, { method: 'POST', headers: { origin: 'https://attacker.example' } }), 403)
    assert.equal(await send(api, { headers: { 'sec-fetch-site': 'cross-site' } }), 403)
    assert.equal(await send(api, { headers: { host: `attacker.example:${desktop.port}` } }), 403)
    assert.equal(calls, 2)
    assert.deepEqual(forwardedOrigins, [undefined, undefined])
  } finally {
    await desktop.close()
    await new Promise(resolve => gateway.close(resolve))
  }
})

test('optional runtime is local and cannot be installed by cross-origin requests', async () => {
  let starts = 0
  const vectorRuntime = { start: () => { starts++ }, status: () => ({ state: starts ? 'installing' : 'missing' }) }
  const desktop = await startDesktopServer({ vectorRuntime })
  try {
    const url = `${desktop.url}/api/desktop/vector-runtime`
    assert.deepEqual(await (await fetch(url)).json(), { state: 'missing' })
    assert.equal(await send(url, { method: 'POST' }), 403)
    assert.equal(await send(url, { method: 'POST', headers: { origin: 'https://other.example' } }), 403)
    assert.equal(await send(url, { method: 'PUT', headers: { origin: desktop.url } }), 405)
    assert.equal(starts, 0)
    const response = await fetch(url, { method: 'POST', headers: { origin: desktop.url } })
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { state: 'installing' })
    assert.equal(starts, 1)
    assert.equal(await send(`${desktop.url}/api/agent/knowledge/status`), 503)
  } finally {
    await desktop.close()
  }
})
