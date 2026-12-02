# TASK-2026-12-02-optional-vector-runtime — install desktop vectors on demand

Type: feature
Tier: T3
Tooling: repo-native
Risk: high (dependency provisioning)
Design status: draft
Implementation: implemented
Verification: passed locally (AC-1–AC-3); AC-4 tracked on GitHub
Evidence: unknown

## Contract and design

Full desktop builds ship the existing Agent and its shared dependency closure,
without the packages used only by Chroma/ONNX. Source, Docker and thin desktop
builds retain the existing behavior. A packaged user clicks **安装知识库组件** on
the knowledge page. No download occurs on startup, visiting a page or opening a
coach conversation. Local practice, SQLite memory and keyword-based ReMe continue
without the extension. Existing knowledge, vectors and config are not moved.

- `GET /api/desktop/vector-runtime` is desktop-local and uses the shell's
  loopback/origin checks, not the Java Gateway. Returns `{state}` with
  `missing | installing | failed | restart_required | ready`; where unsupported,
  404. `POST` to the same URL starts one installation and returns its new state.
  It accepts no installation arguments. Repeated requests share the same job.
- The Electron main process runs bundled Python with a bundled installer wheel;
  it installs from PyPI using a pinned hash allowlist, wheel-only and no dependency
  resolution or ambient pip configuration. A temporary directory is import-checked
  before an atomic rename under app userData; partial installs are not activated.
  Quit cancels and joins the install. ABI/platform and lock fingerprint identify
  the runtime. The Agent adds it to PYTHONPATH on the next launch; the UI prompts
  for a restart without interrupting current practice. The default local embedding
  model can still download separately on its first actual use.
- The mobile/web knowledge page is unchanged when the desktop endpoint is absent;
  packaged missing/installing/failed/restart states disable indexing, preserving
  the knowledge data and access to SQLite-backed memory points.

## Acceptance and scope

- AC-1: v0.2.2 DMG/ZIP omit Chroma and ONNX runtime from the `.app`. Measure
  relative to v0.2.1, before download, with both copies on the same filesystem.
- AC-2: packaged app boots without optional dependencies, serves Gateway/Agent
  profile and local model SSE, and completes the FOCUS and Python practice flow.
- AC-3: run one actual on-demand install; observe a single job and a state change,
  restart with the same profile, and index/query local Chroma with known vectors.
  Cover failure/retry, and reject an unauthorized browser origin without invoking
  the installer. No external model credentials or personal data used.
- AC-4: bump manifest and lock versions to 0.2.2, publish commit/tag to origin and
  verify the assets on GitHub Release. Do not replace previous releases.

Scope: desktop sidecar build scripts, desktop server/main/installer, knowledge
page and focused tests, docs, version metadata. No workflow, secret, or repo
runtime data edits. Use `docs/intent/tasks/2026-12-02-desktop-footprint.md` for the
first-round trim and baseline.

## Verification

macOS 27.2.1 arm64, Node 26.13.1, uv 0.11.24, CPython 3.12.13 and
OpenJDK 21.0.13.1. SHA-256 of the `shasum -a 256` manifest for the desktop
runtime/build inputs, both desktop version manifests, and knowledge page/test:
`dd584dba124db210159613dea1cec4557fb7818e1a068ab7ecc2bef7963fa49e`.
Times are UTC on the task date. The design was not independently reviewed.

```text
EVIDENCE-207  scope checks (09:47:40–09:47:42 and 09:50:30–09:50:33, exit 0)
desktop/: node --test tests/server.test.mjs tests/services.test.mjs — 6 passed
frontend/: npx tsc --noEmit
frontend/: npx eslint src/pages/KnowledgeBasePage.tsx src/pages/KnowledgeBasePage.test.tsx
frontend/: npx vitest run src/pages/KnowledgeBasePage.test.tsx — 7 passed
Result: route origin rejection, runtime UI gating, retry and web behavior.

EVIDENCE-208  clean package (09:56:31–09:57:29 and 09:57:52–09:57:59, exit 0)
desktop/: node --check on installer and build scripts
desktop/: JAVA_HOME=/opt/homebrew/opt/openjdk@21 npm run prepare:sidecar
desktop/: CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:arm64 -- --publish never
desktop/: npm run verify:mac:arm64 && npm run verify:mac:sidecar
Result: uv check passed on 138 core packages; arm64 DMG and ZIP built. The
ZIP verifier found the installer and native DNS, but no Chroma or ONNX.

EVIDENCE-209  desktop baseline and cancellation (09:57:12–09:57:52, exit 0)
desktop/: npm run verify:services; npm run verify:conversation (packaged sidecar)
desktop/: hdiutil verify dist/AlgoCoach-0.2.2-arm64.dmg
desktop/: npm run verify:packaged-python on app copied from DMG
Result: core profile and local stub SSE, FOCUS, Python fail/pass and service
shutdown. A temporary installer run cancelled during staging joined its
child and removed the partial install; the next launch was still missing.

EVIDENCE-210  installed app and paired disk size (10:06:21–10:07:52, exit 0)
desktop/: hdiutil attach read-only, ditto copy, hdiutil detach, du -sk
desktop/: temporary Node CDP smoke harness on v0.2.2 copy
Result: cross-origin POST rejected; deliberate storage obstruction showed
retry; clicking retry fetched 23 locked wheels from PyPI. Duplicate install
requests shared the job. Restarted the app with the same profile, uploaded
a TXT using a local deterministic embedding server, then found the document
through the persisted Chroma index. No real provider credentials or documents.
```

| ARM64 artifact | v0.2.1 | v0.2.2 before download |
|---|---:|---:|
| Installed `.app` (`du -sk`, paired copies) | 1,079,244 KiB | 655,988 KiB |
| DMG (`stat -f '%z'`) | 380,058,458 bytes | 289,671,263 bytes |
| ZIP (`stat -f '%z'`) | 382,308,350 bytes | 290,837,459 bytes |

No default embedding model download, Intel hardware run, or Linux first-time
installation was exercised locally.
