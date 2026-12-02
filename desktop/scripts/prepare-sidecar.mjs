// Build a relocatable sidecar from a platform-native standalone Python and JDK.
// The supplied Python environment must already contain the core Agent requirements.
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { VECTOR_RUNTIME_PACKAGES, normalizePackageName, vectorRequirements } from './agent-lock.mjs'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const output = join(repo, 'desktop', 'sidecar-stage')
const python = process.env.ALGOCOACH_BUILD_PYTHON ?? join(repo, 'desktop/sidecar-build-env/bin/python')
const probe = spawnSync(python, ['-c', 'import json,platform,sys,sysconfig; print(json.dumps({"base":sys.base_prefix,"site":sysconfig.get_path("purelib"),"version":list(sys.version_info[:2]),"machine":platform.machine()}))'], { encoding: 'utf8' })
if (probe.status !== 0) throw new Error(`无法读取 Python 环境: ${probe.stderr}`)
const info = JSON.parse(probe.stdout)
if (info.version[0] !== 3 || info.version[1] !== 12 || !existsSync(join(info.base, 'bin/python3.12')) || !existsSync(join(info.base, 'BUILD'))) throw new Error('需要 python-build-standalone 的 Python 3.12 环境')
const normalizedArch = value => ({ x86_64: 'x64', amd64: 'x64', AMD64: 'x64', aarch64: 'arm64', arm64: 'arm64' }[value] ?? value)
if (normalizedArch(info.machine) !== process.arch) throw new Error('Python 架构与构建进程不一致')
const lockText = readFileSync(join(repo, 'desktop/agent-requirements.lock'), 'utf8')
const installed = readdirSync(info.site)
  .map(name => /^(.+)-[^-]+\.dist-info$/.exec(name)?.[1])
  .filter(Boolean).map(normalizePackageName)
const optional = VECTOR_RUNTIME_PACKAGES.filter(name => installed.includes(name))
if (optional.length) throw new Error(`构建 Python 仍包含向量依赖 (${optional.join(', ')})；请运行 npm run prepare:sidecar 使用核心环境`)
const ensurepipWheels = join(info.base, `lib/python${info.version[0]}.${info.version[1]}`, 'ensurepip', '_bundled')
if (!existsSync(ensurepipWheels)) throw new Error('构建用 Python 缺少 ensurepip 内置 pip wheel')
const pipWheels = readdirSync(ensurepipWheels).filter(name => /^pip-.*\.whl$/.test(name)).sort()
const pipWheel = pipWheels.find(name => name.endsWith('-py3-none-any.whl')) ?? pipWheels[0]
if (!pipWheel) throw new Error('构建用 Python 缺少 ensurepip 内置 pip wheel')
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java') : 'java'
const javaInfo = spawnSync(java, ['-XshowSettings:properties', '-version'], { encoding: 'utf8' })
const javaHome = /^\s*java\.home = (.+)$/m.exec(javaInfo.stderr ?? '')?.[1]?.trim()
if (javaInfo.status !== 0 || !javaHome) throw new Error(`无法读取 Java 运行时：${javaInfo.error?.message ?? javaInfo.stderr}`)
const javaArch = /os\.arch\s*=\s*(\S+)/.exec(javaInfo.stderr)?.[1]
if (normalizedArch(javaArch) !== process.arch) throw new Error('JDK 架构与构建进程不一致')
const jlink = join(javaHome, 'bin/jlink')
const jmods = join(javaHome, 'jmods')
if (!existsSync(jlink) || !existsSync(join(jmods, 'java.base.jmod'))) throw new Error(`需要带 jlink 和 jmods 的完整 JDK：${javaHome}`)
const jar = join(repo, 'backend/gateway/target/gateway-0.1.0.jar')
if (!existsSync(jar)) throw new Error('缺少 Gateway JAR，请先构建 backend/gateway')
rmSync(output, { recursive: true, force: true })
mkdirSync(join(output, 'backend/gateway/target'), { recursive: true })
mkdirSync(join(output, 'backend/agent'), { recursive: true })
mkdirSync(join(output, 'vector-runtime'), { recursive: true })
const filter = source => !source.includes('__pycache__') && !source.endsWith('.pyc')
const pythonRoot = join(output, 'python')
const pythonBin = join(info.base, 'bin')
const buildOnlyPythonPaths = new Set([
  'include', 'lib/python3.12/ensurepip', 'lib/python3.12/idlelib', 'lib/python3.12/site-packages',
].map(path => join(info.base, path)))
// Dereference build-machine links, but restore the launcher aliases as local
// relative links instead of shipping three copies of the same executable.
cpSync(info.base, pythonRoot, {
  recursive: true,
  dereference: true,
  filter: source => filter(source) && !buildOnlyPythonPaths.has(source)
    && (dirname(source) !== pythonBin || source === join(pythonBin, 'python3.12')),
})
for (const alias of ['python', 'python3']) symlinkSync('python3.12', join(pythonRoot, 'bin', alias))
cpSync(info.site, join(output, 'site-packages'), { recursive: true, dereference: true, filter })
writeFileSync(join(output, 'vector-runtime/requirements.lock'), vectorRequirements(lockText))
copyFileSync(join(ensurepipWheels, pipWheel), join(output, 'vector-runtime/pip.whl'))
cpSync(join(repo, 'backend/agent/app'), join(output, 'backend/agent/app'), { recursive: true, filter })
cpSync(jar, join(output, 'backend/gateway/target/gateway-0.1.0.jar'))
// Retain Java SE plus extensions for Gateway encodings, TLS, metrics and
// networking; omit JDK developer tools and compress the runtime resources.
const javaModules = 'java.se,jdk.charsets,jdk.crypto.ec,jdk.localedata,jdk.management,jdk.naming.dns,jdk.net,jdk.unsupported,jdk.zipfs'
const result = spawnSync(jlink, ['--module-path', jmods, '--add-modules', javaModules, '--compress=zip-6', '--strip-debug', '--no-header-files', '--no-man-pages', '--output', join(output, 'java')], { stdio: 'inherit' })
if (result.status !== 0) throw new Error('jlink 构建失败')
assertRelocatable(output)
writeFileSync(join(output, 'platform.json'), JSON.stringify({ platform: process.platform, arch: process.arch }) + '\n')
console.log(`已准备侧车运行目录：${output}`)

function assertRelocatable(root) {
  const boundary = `${resolve(root)}${sep}`
  const visit = directory => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isSymbolicLink()) {
        const target = readlinkSync(path)
        const resolvedTarget = resolve(dirname(path), target)
        if (resolvedTarget !== resolve(root) && !resolvedTarget.startsWith(boundary)) {
          throw new Error(`侧车包含指向构建目录之外的符号链接：${path} -> ${target}`)
        }
      } else if (entry.isDirectory()) {
        visit(path)
      }
    }
  }
  visit(root)
}
