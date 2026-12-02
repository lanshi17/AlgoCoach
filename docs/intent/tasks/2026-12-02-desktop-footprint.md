# TASK-2026-12-02-desktop-footprint — reduce installed desktop size

Type: refactor (packaging optimization)
Tier: T2
Tooling: repo-native
Risk: medium
Design status: draft
Implementation: implemented
Verification: passed locally on Apple Silicon
Evidence: unknown

## Baseline

User reported an installed footprint of about 1 GB. On the same macOS arm64
host, `du -k -d 1` on the v0.2.1 bundle reported 1,142,708 KiB for `Contents`:
847,524 KiB for the sidecar (487,884 KiB Python dependencies, 167,684 KiB Java,
109,500 KiB standalone Python, 82,452 KiB backend), 261,072 KiB for Electron
frameworks and helpers, and the rest for application resources. The staged full
Java image was 165,156 KiB; a temporary Java SE image with compressed resources
and the runtime extensions listed below was 61,968 KiB and ran `java -version`.

## Design and acceptance

- AC-1: Reduce the installed arm64 bundle by at least 15% using the same
  `du -sk` measurement on the same host. Do not change the full vs thin
  distribution decision or publish over the existing v0.2.1 release.
- AC-2: Stage a compressed Java SE image plus supported platform runtime
  extensions (including GB18030, TLS EC, native sockets, JVM metrics, JNDI DNS,
  and locales), not every JDK module. Preserve the complete Gateway JAR.
- AC-3: Keep one Python 3.12 launcher with relocatable `python`/`python3`
  aliases. Omit base distribution setup and development tools; preserve the
  separately installed Agent dependencies and Python standard-library runtime.
- AC-4: macOS Electron keeps English fallback and both Chinese locales. Native
  DNS, Gateway/Agent profile and model stream, and the installed FOCUS/Python
  flow still work. Verify offline local knowledge indexing without a model download.

Scope: `desktop/scripts/prepare-sidecar.mjs`, `desktop/package.json`,
`desktop/README.md`, this record. Build an unpublished candidate separately
from existing release artifacts. Runtime data, credentials, and workflows
are out of scope. No Agent dependency removals: Chroma and AgentScope declare
large dependencies and their supported runtime paths must remain intact.

## Verification

macOS 27.2.1 arm64, OpenJDK 21.0.13.1, Python 3.12.13, Node 26.13.1,
Electron 39.8.10. Input fingerprint, SHA-256 over `shasum -a 256` output
for `scripts/prepare-sidecar.mjs`, `package.json`, `README.md` (from `desktop/`):
`3c4380e0073cf0c0786ead2362f3664a0bb9a5d8c67825ef4efe93747921dcc0`.
All times below are UTC on the task date; command cwd is `desktop/` unless noted.

```text
EVIDENCE-202  candidate build (09:26:50–09:28:03, exit 0)
node --check scripts/prepare-sidecar.mjs
JAVA_HOME=/opt/homebrew/opt/openjdk@21 node scripts/prepare-sidecar.mjs
CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:sidecar -- --publish never --config.directories.output=dist/footprint
Result: Vite production build, arm64 DMG and ZIP. v0.2.1 release assets unchanged.

EVIDENCE-203  sidecars and resources (09:27:29–09:27:48, exit 0)
node --test tests/server.test.mjs tests/services.test.mjs
ALGOCOACH_SERVICE_ROOT="$candidateSidecar" LOGGING_LEVEL_IO_NETTY_RESOLVER_DNS=DEBUG npm run verify:services
ALGOCOACH_SERVICE_ROOT="$candidateSidecar" npm run verify:conversation
Result: 5 tests passed; native DNS provider available; Gateway/Agent profile,
isolated data files and local model SSE passed. Python aliases were relative,
both launched, and en/zh_CN/zh_TW locale files were present without ja.

EVIDENCE-204  runtime capability probes (09:28:14–09:28:16, exit 0)
Repository root: packaged python3.12 with sidecar PYTHONHOME/PYTHONPATH and
HF_HUB_OFFLINE=1 upserted and retrieved documents using fixed embeddings in
temporary Chroma storage; ONNX CPU provider was available. Host javac compiled
a temporary probe that the bundled java ran: GB18030 round trip, EC keypair,
TLS 1.3 context and JDBC. java --list-modules did not include jdk.compiler.

EVIDENCE-205  artifact and installed smoke (09:28:33–09:29:02, exit 0)
node scripts/verify-macos-sidecar.mjs (temporary root pointing dist to the candidate)
hdiutil verify dist/footprint/AlgoCoach-0.2.1-arm64.dmg
Read-only hdiutil attach, ditto copy, then detach.
ALGOCOACH_DESKTOP_BINARY="$copiedApp/Contents/MacOS/算法练习室" npm run verify:packaged-python
Result: arm64 ZIP verified; DMG copy launched, FOCUS and Python fail/pass
workflow passed; both bundled services exited cleanly.

EVIDENCE-206  paired installed size (09:29:23–09:29:37, exit 0)
Read-only hdiutil attach and ditto each .app into the same temporary directory;
du -sk measured 1,079,244 KiB (old) vs 894,148 KiB (candidate), down 17.15%.
du -Ask: 1,032,029 KiB vs 849,547 KiB. No user data included in either count.
stat -f '%z %N': DMG 380,058,458 vs 343,264,334 bytes, down 9.68%;
ZIP 382,308,350 vs 347,631,040 bytes, down 9.07%.
```

Linux/Intel packages, real model providers, and the first default embedding
model download were not exercised. Candidate is local and was not published.
