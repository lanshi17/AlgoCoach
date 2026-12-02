import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { devNull } from 'node:os'
import { delimiter, join } from 'node:path'
function run(python, args, { signal, ...options }) {
  const child = spawn(python, args, {
    ...options, stdio: 'ignore', killSignal: 'SIGKILL',
    signal: AbortSignal.any([signal, AbortSignal.timeout(300000)]),
  })
  const { promise, resolve, reject } = Promise.withResolvers()
  let spawnError
  child.once('error', error => { spawnError = error })
  child.once('close', (code, killedBy) => {
    if (spawnError) reject(spawnError)
    else if (code === 0) resolve()
    else reject(new Error(`Python exited with ${killedBy ?? code}`))
  })
  return promise
}

export function createVectorRuntime({ root, userData }) {
  const resources = join(root, 'vector-runtime')
  const lock = join(resources, 'requirements.lock')
  const wheel = join(resources, 'pip.whl')
  const python = join(root, 'python', 'bin', 'python3.12')
  const fingerprint = createHash('sha256').update(readFileSync(lock)).digest('hex')
  const store = join(userData, 'vector-runtime')
  const destination = join(store, `${process.platform}-${process.arch}-cp312-${fingerprint}`)
  const activePath = existsSync(destination) ? destination : undefined
  let state = activePath ? 'ready' : 'missing'
  let job
  const controller = new AbortController()

  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(PYTHON|PIP_)/.test(name))),
    PYTHONHOME: join(root, 'python'),
    PYTHONNOUSERSITE: '1',
    PYTHONDONTWRITEBYTECODE: '1',
    PIP_CONFIG_FILE: devNull,
  }

  async function install() {
    await mkdir(store, { recursive: true })
    const pending = await mkdtemp(join(store, '.install-'))
    const options = { cwd: pending, signal: controller.signal }
    try {
      await run(python, ['-P', '-m', 'pip', '--isolated', '--disable-pip-version-check', 'install',
        '--index-url=https://pypi.org/simple', '--only-binary=:all:', '--require-hashes', '--no-deps',
        '--no-input', '--no-cache-dir', '--no-compile', '--timeout=20', '--retries=1',
        '--target', pending, '-r', lock], { ...options, env: { ...env, PYTHONPATH: wheel } })
      await run(python, ['-P', '-c', 'import chromadb, onnxruntime, tokenizers; assert "CPUExecutionProvider" in onnxruntime.get_available_providers()'], {
        ...options, env: { ...env, PYTHONPATH: [join(root, 'site-packages'), pending].join(delimiter) },
      })
      controller.signal.throwIfAborted()
      await rename(pending, destination)
    } finally {
      await rm(pending, { recursive: true, force: true })
    }
  }

  return {
    activePath,
    status: () => ({ state }),
    start() {
      if (controller.signal.aborted || (state !== 'missing' && state !== 'failed')) return
      state = 'installing'
      job = install().then(() => { state = 'restart_required' }, error => {
        state = 'failed'
        if (!controller.signal.aborted) console.warn('[desktop] 知识库组件安装失败', error.code ?? error.message)
      })
    },
    async stop() {
      controller.abort()
      await job
    },
  }
}
