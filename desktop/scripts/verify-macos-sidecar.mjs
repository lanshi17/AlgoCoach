import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'darwin' || process.arch !== 'arm64') {
  throw new Error(`需要在 macOS arm64 runner 上运行，当前为 ${process.platform}/${process.arch}`)
}
const desktopRoot = fileURLToPath(new URL('..', import.meta.url))
const manifestPath = join(desktopRoot, 'sidecar-stage', 'platform.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
if (manifest.platform !== 'darwin' || manifest.arch !== 'arm64') throw new Error(`侧车架构不匹配：${manifest.platform}/${manifest.arch}`)
for (const relative of ['sidecar-stage/python/bin/python3.12', 'sidecar-stage/java/bin/java']) {
  const file = join(desktopRoot, relative)
  if (!existsSync(file)) throw new Error(`缺少侧车运行时：${relative}`)
  const result = spawnSync('file', [file], { encoding: 'utf8' })
  if (result.status !== 0 || !/arm64|universal/i.test(result.stdout)) throw new Error(`运行时不是 arm64/universal：${result.stdout}`)
}
const dist = join(desktopRoot, 'dist')
const { version } = JSON.parse(readFileSync(join(desktopRoot, 'package.json'), 'utf8'))
const zip = `AlgoCoach-${version}-arm64.zip`
const artifacts = [`AlgoCoach-${version}-arm64.dmg`, zip]
for (const name of artifacts) {
  if (!statSize(join(dist, name))) throw new Error(`缺少 macOS arm64 产物：${name}`)
}
const unpacked = mkdtempSync(join(tmpdir(), 'algocoach-macos-sidecar-'))
try {
  // macOS runners may ship a BSD unzip that cannot inspect electron-builder's
  // zip metadata consistently. ditto is the platform-native extractor and
  // preserves the .app bundle layout needed by the recursive sidecar check.
  const extracted = spawnSync('ditto', ['-x', '-k', join(dist, zip), unpacked], { encoding: 'utf8' })
  if (extracted.status !== 0) throw new Error(`无法解压 macOS zip：${extracted.stderr || extracted.error?.message || '未知错误'}`)
  const appName = readdirSync(unpacked).find(name => name.endsWith('.app'))
  if (!appName) throw new Error('macOS zip 中缺少 .app')
  const appRoot = join(unpacked, appName)
  const python = findFile(appRoot, path => path.endsWith(join('python', 'bin', 'python3.12')))
  const java = findFile(appRoot, path => path.endsWith(join('java', 'bin', 'java')))
  const gateway = findFile(appRoot, path => path.endsWith(join('backend', 'gateway', 'target', 'gateway-0.1.0.jar')))
  if (!python || !java || !gateway) throw new Error('macOS zip 解压后没有找到完整 sidecar（Python、Java 或 Gateway JAR）')
  const sidecar = python.slice(0, -join('python', 'bin', 'python3.12').length - 1)
  for (const file of ['vector-runtime/requirements.lock', 'vector-runtime/pip.whl']) {
    if (!statSize(join(sidecar, file))) throw new Error(`macOS zip 内缺少安装组件：${file}`)
  }
  const pythonProbe = spawnSync(python, ['-s', '-P', '-c', `
import importlib.util, platform, sys, zipfile

if platform.machine() not in ('arm64', 'aarch64'):
    sys.exit('打包 Python 不是 arm64')
if any(importlib.util.find_spec(name) for name in ('chromadb', 'onnxruntime')):
    sys.exit('基础包不应内置 Chroma 或 ONNX')
with zipfile.ZipFile(sys.argv[1]) as gateway:
    resolvers = [name for name in gateway.namelist()
                 if name.startswith('BOOT-INF/lib/netty-resolver-dns-native-macos-')]
if len(resolvers) != 1 or not resolvers[0].endswith('-osx-aarch_64.jar'):
    sys.exit(f'Gateway JAR 必须且只能包含 arm64 macOS DNS 解析器：{resolvers}')
`, gateway], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONHOME: join(sidecar, 'python'), PYTHONPATH: join(sidecar, 'site-packages'), PYTHONDONTWRITEBYTECODE: '1' },
    timeout: 30000,
  })
  if (pythonProbe.status !== 0) throw new Error(`打包 Python/Gateway 验证失败：${pythonProbe.stderr || pythonProbe.error}`)
  const javaProbe = spawnSync(java, ['-version'], { encoding: 'utf8', timeout: 30000 })
  if (javaProbe.status !== 0) throw new Error(`打包 Java 无法启动：${javaProbe.stderr || javaProbe.error}`)
} finally {
  rmSync(unpacked, { recursive: true, force: true })
}
console.log(`macOS arm64 sidecar and Gateway DNS resolver verified: ${artifacts.join(', ')}`)

function findFile(root, predicate) {
  const visit = directory => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        const found = visit(path)
        if (found) return found
      } else if (entry.isFile() && predicate(path)) {
        return path
      }
    }
    return null
  }
  return visit(root)
}

function statSize(path) {
  try { return statSync(path).size > 0 } catch { return false }
}
