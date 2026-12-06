/**
 * Release update checks against the desktop shell's local endpoint.
 *
 * The endpoint exists only inside the packaged desktop app (and the desktop
 * dev shell). A browser or the ordinary web build gets a 404 or an HTML
 * fallback, which surfaces as `unsupported` so the settings page can hide the
 * update controls instead of showing a broken check.
 */

export type DesktopUpdateState = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error'

export interface DesktopUpdateStatus {
  state: DesktopUpdateState
  currentVersion: string | null
  latestVersion: string | null
  releaseUrl: string | null
  downloadPath: string | null
}

const UPDATES_ENDPOINT = '/api/desktop/updates'
const APPLY_ENDPOINT = '/api/desktop/updates/apply'

function parseStatus(body: string): DesktopUpdateStatus | null {
  try {
    const value = JSON.parse(body) as Partial<DesktopUpdateStatus> | null
    if (!value || typeof value.state !== 'string') return null
    return {
      state: value.state as DesktopUpdateState,
      currentVersion: typeof value.currentVersion === 'string' ? value.currentVersion : null,
      latestVersion: typeof value.latestVersion === 'string' ? value.latestVersion : null,
      releaseUrl: typeof value.releaseUrl === 'string' ? value.releaseUrl : null,
      downloadPath: typeof value.downloadPath === 'string' ? value.downloadPath : null,
    }
  } catch {
    return null
  }
}



/** Read the current update state; `null` means the desktop endpoint is absent. */
export async function probeDesktopUpdate(): Promise<DesktopUpdateStatus | null> {
  try {
    const response = await window.fetch(UPDATES_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    if (response.status === 404 || !response.ok) return null
    return parseStatus(await response.text())
  } catch {
    return null
  }
}

/** Ask the desktop shell to check the release feed, downloading the installer when newer. */
export async function checkDesktopUpdate(): Promise<DesktopUpdateStatus> {
  const response = await window.fetch(UPDATES_ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`检查更新失败：${response.status}`)
  const status = parseStatus(await response.text())
  if (!status) throw new Error('检查更新返回了无效的状态')
  return status
}

/** Open the prepared installer; the shell quits so it can replace the app. */
export async function applyDesktopUpdate(): Promise<void> {
  const response = await window.fetch(APPLY_ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const message = await response.text().catch(() => '')
    throw new Error(message || `启动更新失败：${response.status}`)
  }
}
