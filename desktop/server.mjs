import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import https from 'node:https'
import { URL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FRONTEND_DIST = join(ROOT, 'frontend', 'dist')
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

export function startDesktopServer({ port = 0, distRoot = FRONTEND_DIST, gatewayBaseUrl = process.env.ALGOCOACH_GATEWAY_URL ?? 'http://127.0.0.1:8080', vectorRuntime, updateChecker } = {}) {
  const gateway = new URL(gatewayBaseUrl)
  const server = http.createServer(async (request, response) => {
    if (!isAllowedRequest(request, server.address())) {
      response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('请求来源不被允许')
      return
    }
    if (request.url === '/api/desktop/vector-runtime') {
      if (!vectorRuntime) { response.writeHead(404).end(); return }
      if (request.method !== 'GET' && request.method !== 'POST') {
        response.writeHead(405, { allow: 'GET, POST' }).end()
        return
      }
      if (request.method === 'POST') vectorRuntime.start()
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      response.end(JSON.stringify(vectorRuntime.status()))
      return
    }
    if (request.url === '/api/desktop/updates') {
      if (!updateChecker) { response.writeHead(404).end(); return }
      if (request.method !== 'GET' && request.method !== 'POST') {
        response.writeHead(405, { allow: 'GET, POST' }).end()
        return
      }
      if (request.method === 'POST') {
        const result = await updateChecker.check()
        response.writeHead(result.state === 'error' ? 503 : 200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        response.end(JSON.stringify(result))
        return
      }
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      response.end(JSON.stringify(updateChecker.status()))
      return
    }
    if (request.url === '/api/desktop/updates/apply') {
      if (!updateChecker) { response.writeHead(404).end(); return }
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' }).end()
        return
      }
      try {
        await updateChecker.apply()
        response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        response.end(JSON.stringify(updateChecker.status()))
      } catch (error) {
        response.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        response.end(JSON.stringify({ message: String(error?.message ?? error) }))
      }
      return
    }
    if (vectorRuntime && !vectorRuntime.activePath && request.url?.startsWith('/api/agent/knowledge/')) {
      response.writeHead(503, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ message: '请先安装知识库组件，然后退出并重新打开应用。' }))
      return
    }
    if (request.url?.startsWith('/api') || request.url?.startsWith('/animations')) {
      proxyRequest(request, response, gateway)
      return
    }
    serveFile(request, response, distRoot)
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('桌面本地服务没有返回端口'))
        return
      }
      resolve({
        port: address.port,
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise(done => server.close(() => done())),
      })
    })
  })
}


// The server has a stable loopback origin for persistent browser storage. Do
// not let a remote page or a DNS-rebinding hostname use it as an API proxy.
function isAllowedRequest(request, address) {
  if (!address || typeof address === 'string') return false
  const authority = `127.0.0.1:${address.port}`
  if (request.headers.host !== authority) return false
  const origin = request.headers.origin
  if (origin && origin !== `http://${authority}`) return false
  if (request.headers['sec-fetch-site'] === 'cross-site') return false
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method ?? '') && !origin) return false
  return true
}

function serveFile(request, response, distRoot) {
  let pathname
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://desktop.local').pathname)
  } catch {
    response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    response.end('无效的资源路径')
    return
  }
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1)
  const candidate = normalize(join(distRoot, relative))
  const safeRoot = `${normalize(distRoot)}${sep}`
  const isSafe = candidate === normalize(distRoot) || candidate.startsWith(safeRoot)
  const filePath = isSafe && existsSync(candidate) && statSync(candidate).isFile() ? candidate : join(distRoot, 'index.html')
  if (!existsSync(filePath)) {
    response.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' })
    response.end('前端尚未构建，请先运行 npm run build:frontend')
    return
  }
  response.writeHead(200, {
    'content-type': MIME_TYPES[extname(filePath)] ?? 'application/octet-stream',
    'cache-control': filePath.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  createReadStream(filePath).pipe(response)
}

function proxyRequest(request, response, gateway) {
  const target = new URL(request.url ?? '/', gateway)
  const transport = target.protocol === 'https:' ? https : http
  // Origin was already validated against the desktop server. The gateway is
  // a separate loopback origin and must not treat this internal hop as CORS.
  const headers = { ...request.headers, host: target.host }
  delete headers.origin
  const upstream = transport.request(target, {
    method: request.method,
    headers,
  }, result => {
    response.writeHead(result.statusCode ?? 502, result.headers)
    result.pipe(response)
  })
  upstream.on('error', error => {
    response.writeHead(503, { 'content-type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ message: `网关暂不可用：${error.message}` }))
  })
  request.pipe(upstream)
}
