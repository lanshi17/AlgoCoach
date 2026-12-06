/**
 * Release update checks against the public GitHub Releases feed.
 *
 * The desktop shell is not code-signed or notarized, so it cannot replace
 * itself while running (macOS Gatekeeper would quarantine an in-place swap
 * and Linux AppImages are single immutable files). The flow is therefore
 * check-and-download-then-apply-on-restart: a new release is announced to the
 * UI, the installer is downloaded to a cache directory, and the user applies
 * it by quitting and reopening the app, which runs the prepared installer.
 */
import { existsSync, rmSync, createWriteStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import https from 'node:https'

const UPDATE_CACHE = join(tmpdir(), 'algocoach-updates')
const OWNER = 'lanshi17'
const REPO = 'AlgoCoach'
// Keep one prepared installer; older downloads are removed on the next check.
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000
const HTTP_TIMEOUT_MS = 15_000

/**
 * Compare dotted version strings such as 0.2.8 vs 0.2.10.
 * Pre-release suffixes are not expected in this project's releases.
 */
export function compareVersions(a, b) {
  const pa = String(a).split('.')
  const pb = String(b).split('.')
  for (let index = 0; index < Math.max(pa.length, pb.length); index += 1) {
    const delta = (Number(pa[index]) || 0) - (Number(pb[index]) || 0)
    if (delta !== 0) return delta
  }
  return 0
}

function fetchJson(url, { signal } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'algocoach-desktop' },
      timeout: HTTP_TIMEOUT_MS,
      signal,
    }, response => {
      const body = []
      response.on('data', chunk => body.push(chunk))
      response.on('end', () => {
        if (response.statusCode !== 200) {
          reject(new Error(`更新源返回 HTTP ${response.statusCode}`))
          return
        }
        try {
          resolve(JSON.parse(Buffer.concat(body).toString('utf8')))
        } catch (error) {
          reject(new Error('更新源返回了无效 JSON'))
        }
      })
    })
    request.on('timeout', () => request.destroy(new Error('检查更新超时')))
    request.on('error', reject)
  })
}

export function assetForRelease(release, platform = process.platform, arch = process.arch) {
  const suffixes = platform === 'darwin'
    ? arch === 'arm64' ? ['-arm64.dmg', '-arm64.zip'] : ['-x64.dmg', '-x64.zip']
    : ['-x86_64.AppImage', '-amd64.deb']
  return (release.assets || []).find(asset => suffixes.some(suffix => asset.name.endsWith(suffix)))
}

export function createUpdateChecker({ currentVersion, platform = process.platform, arch = process.arch }) {
  let state = 'idle' // idle | checking | available | downloading | ready | error
  let latest = null
  let preparedPath = null
  let job = null
  const controller = new AbortController()

  function status() {
    return {
      state,
      currentVersion,
      latestVersion: latest?.tag_name ?? null,
      releaseUrl: latest?.html_url ?? null,
      downloadPath: preparedPath,
    }
  }

  function rememberRelease(release) {
    latest = release
    if (!release) return
    // Drop installables from previous checks so only one prepared file exists.
    if (existsSync(UPDATE_CACHE)) {
      rmSync(UPDATE_CACHE, { recursive: true, force: true })
    }
  }

  function downloadTo(location, staging, resolve, reject) {
    const request = https.get(location, {
      headers: { 'user-agent': 'algocoach-desktop' },
      timeout: DOWNLOAD_TIMEOUT_MS,
      signal: controller.signal,
    }, response => {
      // GitHub asset URLs redirect to a signed object-storage URL; follow
      // one hop rather than streaming the redirect body.
      if (response.statusCode === 302 && response.headers.location) {
        response.resume()
        downloadTo(response.headers.location, staging, resolve, reject)
        return
      }
      if (response.statusCode !== 200) {
        reject(new Error(`下载更新失败：HTTP ${response.statusCode}`))
        return
      }
      const writer = createWriteStream(staging)
      response.pipe(writer)
      writer.on('finish', () => writer.close(error => (error ? reject(error) : resolve())))
      writer.on('error', reject)
    })
    request.on('timeout', () => request.destroy(new Error('下载更新超时')))
    request.on('error', reject)
  }

  async function downloadAsset(asset) {
    state = 'downloading'
    const { mkdir, rename } = await import('node:fs/promises')
    await mkdir(UPDATE_CACHE, { recursive: true })
    const staging = join(UPDATE_CACHE, `.algocoach-${Date.now()}.part`)
    await new Promise((resolve, reject) => downloadTo(asset.browser_download_url, staging, resolve, reject))
    const finalPath = join(UPDATE_CACHE, asset.name)
    await rename(staging, finalPath)
    preparedPath = finalPath
    state = 'ready'
    return finalPath
  }

  return {
    status,
    async check() {
      if (state === 'checking' || state === 'downloading') return status()
      state = 'checking'
      try {
        const release = await fetchJson(`https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`, { signal: controller.signal })
        const tag = String(release.tag_name || '').replace(/^v/, '')
        if (!tag) throw new Error('更新源没有返回版本号')
        rememberRelease(release)
        if (compareVersions(tag, currentVersion) <= 0) {
          latest = null
          state = 'idle'
          return status()
        }
        const asset = assetForRelease(release, platform, arch)
        if (!asset) {
          state = 'available'
          return status()
        }
        if (preparedPath?.endsWith(asset.name)) {
          // The exact installer for this release is already downloaded.
          state = 'ready'
          return status()
        }
        await downloadAsset(asset)
      } catch (error) {
        state = 'error'
        latest = null
        if (!controller.signal.aborted) console.warn('[desktop] 检查更新失败', error.code ?? error.message)
        return status()
      }
    },
    async apply() {
      // The UI triggers this after the user confirms a restart. The prepared
      // installer is opened by the host platform; the app must then quit so
      // the installer can replace the running bundle.
      if (state !== 'ready' || !preparedPath) throw new Error('没有已下载的更新')
      const { app, shell } = await import('electron')
      const opened = await shell.openPath(preparedPath)
      if (opened) throw new Error(`无法打开更新安装包：${opened}`)
      app.quit()
      return preparedPath
    },
    async stop() {
      controller.abort()
      await job
    },
  }
}
