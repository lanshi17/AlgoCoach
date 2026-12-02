// Split desktop/agent-requirements.lock into the core Agent runtime and the
// optional Chroma/ONNX runtime add-on. Requirement blocks are copied verbatim
// so their hashes and environment markers stay exactly as uv compiled them.
import { createHash } from 'node:crypto'

// Chroma-only closure, derived experimentally with:
//   uv pip compile backend/agent/requirements.txt --universal --python-version 3.12 \
//     --generate-hashes (with chromadb removed, constrained by the full lock)
// Every name below is required only by chromadb/onnxruntime and their transitive
// dependencies, so the core Agent environment can be synced without them.
export const VECTOR_RUNTIME_PACKAGES = Object.freeze([
  'aiohttp-retry',
  'bcrypt',
  'build',
  'chromadb',
  'durationpy',
  'filelock',
  'flatbuffers',
  'fsspec',
  'hf-xet',
  'huggingface-hub',
  'importlib-resources',
  'kubernetes',
  'mmh3',
  'oauthlib',
  'onnxruntime',
  'orjson',
  'overrides',
  'pybase64',
  'pypika',
  'pyproject-hooks',
  'requests-oauthlib',
  'tokenizers',
  'tqdm',
])

const PACKAGE_LINE = /^[A-Za-z0-9]/
const PACKAGE_NAME = /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?/

export function normalizePackageName(name) {
  return name.trim().toLowerCase().replace(/[._-]+/g, '-')
}

// A lock entry starts in column zero; hashes and "# via" comments belong to it.
function splitBlocks(lockText) {
  const lines = lockText.split(/\r?\n/)
  const blocks = []
  let block = null
  for (const line of lines) {
    if (PACKAGE_LINE.test(line)) {
      if (block) blocks.push(block)
      const name = PACKAGE_NAME.exec(line)?.[1]
      if (!name) throw new Error(`无法解析锁定条目：${line}`)
      block = { name: normalizePackageName(name), lines: [line] }
    } else if (block) {
      block.lines.push(line)
    }
  }
  if (block) blocks.push(block)
  // The final newline arrives as a trailing empty line; strip block padding so
  // every entry can be rendered without doubling blank lines.
  for (const entry of blocks) {
    while (entry.lines.length > 1 && entry.lines.at(-1) === '') entry.lines.pop()
  }
  return { blocks }
}

function lockFingerprint(lockText) {
  return createHash('sha256').update(lockText).digest('hex')
}

function splitLock(lockText) {
  const { blocks } = splitBlocks(lockText)
  const vectorNames = new Set(VECTOR_RUNTIME_PACKAGES.map(normalizePackageName))
  const present = new Set(blocks.map(block => block.name))
  const missing = [...vectorNames].filter(name => !present.has(name))
  if (missing.length) throw new Error(`锁定文件缺少向量运行时依赖：${missing.join(', ')}`)
  const vector = blocks.filter(block => vectorNames.has(block.name))
  const core = blocks.filter(block => !vectorNames.has(block.name))
  if (vector.length === 0 || core.length === 0) throw new Error('锁定文件拆分结果为空')
  return { core, vector }
}

function render(blocks) {
  return `${blocks.map(block => block.lines.join('\n')).join('\n')}\n`
}

export function coreRequirements(lockText) {
  const { core } = splitLock(lockText)
  return [
    '# Generated from desktop/agent-requirements.lock for the core Agent runtime.',
    '# Chroma/ONNX runtime packages are intentionally excluded and staged separately.',
    `# base fingerprint SHA-256: ${lockFingerprint(lockText)}`,
    '',
    render(core),
  ].join('\n')
}

export function vectorRequirements(lockText) {
  const { vector } = splitLock(lockText)
  return [
    '# Generated from desktop/agent-requirements.lock for the optional Chroma/ONNX runtime.',
    '# Install wheel-only, without dependency resolution, using --require-hashes.',
    `# base fingerprint SHA-256: ${lockFingerprint(lockText)}`,
    '',
    render(vector),
  ].join('\n')
}
