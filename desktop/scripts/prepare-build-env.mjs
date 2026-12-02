import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { coreRequirements } from './agent-lock.mjs'

const desktop = fileURLToPath(new URL('..', import.meta.url))
const envDir = join(desktop, 'sidecar-build-env')
const lock = join(desktop, 'agent-requirements.lock')
const coreLock = join(envDir, 'core-requirements.lock')
const python = join(envDir, 'bin/python')
function run(args) {
  const result = spawnSync('uv', args, { stdio: 'inherit' })
  if (result.status !== 0) throw new Error(`uv failed: ${args[0]}`)
}
const lockText = readFileSync(lock, 'utf8')
run(['venv', '--clear', '--managed-python', '--python', '3.12', envDir])
writeFileSync(coreLock, coreRequirements(lockText))
run(['pip', 'sync', '--require-hashes', '--python', python, coreLock])
run(['pip', 'check', '--python', python])
