# TASK-2026-12-02-macos-release — build and publish the macOS desktop release

Type: adoption (release verification)
Tier: T3
Tooling: repo-native (omp, 2026-12-02)
Risk: high
Design status: draft
Implementation: implemented
Verification: passed locally (AC-1–AC-4); AC-5 tracked in GitHub
Evidence: unknown (not independently reviewed)

## Objective

Build the Apple Silicon macOS Electron installer with the embedded Gateway,
Agent, Python, and Java sidecar; exercise the packaged user path; fix only
release-blocking defects found by that exercise; and publish the final version
to the configured cloud remote.

## Acceptance conditions

- AC-1: the macOS arm64 build produces non-empty `.dmg` and `.zip` artifacts.
- AC-2: the artifact verifier confirms the package shape and the macOS sidecar
  verifier confirms arm64-compatible Python/Java plus the Gateway JAR after zip
  extraction.
- AC-3: the packaged app opens the guided home, reaches the learning dashboard
  and coding workspace, enters FOCUS with the coach hidden, edits Python code,
  observes a failed sample and then a passing sample, and keeps online submit
  disabled for an offline practice problem.
- AC-4: the packaged app exits cleanly and does not leave its managed services
  running; no credentials or runtime data enter the repository or artifact
  configuration.
- AC-5: final scoped checks pass after the last edit, the release commit is
  pushed to `origin`, and a version tag is pushed so CI can publish GitHub
  Release assets.

## Scope

- Write scope: `desktop/scripts/prepare-sidecar.mjs`,
  `desktop/scripts/verify-packaged-python.mjs`, `desktop/README.md`, and this
  record. Installation QA uses a disposable profile and never opens the live
  profile.
- Protected paths: release artifacts, `.env*`, `data/**`, and workflow files;
  no workflow or secret changes are planned.
- Cloud target: configured Git remote `origin` and its tag-triggered release
  workflow.

## Design decisions

1. Build locally for the current macOS arm64 host using the existing
   `package:mac:sidecar` path; do not cross-build x64 from arm64.
2. Extend the Linux packaged-app smoke command to accept a macOS `.app`
   executable, with platform keyboard shortcuts and a native Electron quit;
   preserve Linux window-close coverage. Use the same flow on the app copied
   out of the mounted DMG. A failed sample and a corrected run distinguish
   execution from a stale success display.
3. Keep the release version at the manifest version unless a release-blocking
   defect requires a source change; if a tag is needed, derive it from the
   desktop manifest version.
4. Do not upload or commit `desktop/dist`, `sidecar-stage`, caches, cookies,
   or local databases. GitHub Actions owns cloud artifact publication.
5. Resolve the selected `java` launcher to its real JDK home before looking up
   `jlink` and `jmods`. The Homebrew Java 21 prefix has working launchers but
   no `jmods` sibling; passing that prefix caused jlink to fail with a missing
   `ModuleTarget` attribute. Reject an incomplete JDK before copying sidecars.

Failure model: mismatched sidecar architecture (ZIP extraction + runtime probes),
GUI launch failure or user-data bleed (real DMG copy + isolated database paths),
regressed practice flow (negative and corrected Python samples + FOCUS checks),
and orphaned managed services (both shutdown logs and application exit).

## Verification record

Environment: Apple Silicon macOS 27.2.1, Node 26.13.1, Bun 1.4.4,
uv 0.11.24, CPython 3.12.13, Homebrew OpenJDK 21.0.13.1,
Electron 39.8.10 / electron-builder 26.18.0. Input fingerprint: SHA-256
`f83d5b46b9f089d32b9562e979f6260ad94a78ae324716303abffa367bd9dbd1`
over `git ls-files -z -- frontend desktop backend .github/workflows/ci.yml |
xargs -0 shasum -a 256` output in index order. Gateway JAR SHA-256:
`f76f217eb430d7522bef28160b3b27600498c8893a49ad9605861a101aaeed51`.
All times below are UTC on the task date; all commands run from `desktop/`.

```text
EVIDENCE-192  final build (08:03:45–08:05:22, exit 0)
node --check scripts/prepare-sidecar.mjs
node --check scripts/verify-packaged-python.mjs
JAVA_HOME=/opt/homebrew/opt/openjdk@21 npm run prepare:sidecar
CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:sidecar -- --publish never
Result: production frontend, full sidecar, DMG and ZIP built.

EVIDENCE-193  JDK negative controls (08:03:45–08:05:22 and 08:04:16–08:04:39 command windows)
JAVA_HOME="$TMPDIR/algocoach-no-jdk" node scripts/prepare-sidecar.mjs
JAVA_HOME="$PWD/sidecar-stage/java" node scripts/prepare-sidecar.mjs
Result: expected exit 1 for an absent launcher and an incomplete JDK.
The staged runtime still passed java -version afterward.

EVIDENCE-194  runtime contracts (08:04:16–08:04:39, exit 0)
npm run verify:runtime
node --test tests/server.test.mjs tests/services.test.mjs
ALGOCOACH_SERVICE_ROOT="$PWD/sidecar-stage" npm run verify:services
ALGOCOACH_SERVICE_ROOT="$PWD/sidecar-stage" npm run verify:conversation
Result: 5 tests passed; Gateway/Agent health, isolated databases and SSE via a
local simulated model. Netty reported a fallback to the system DNS resolver.

EVIDENCE-195  installer contents (08:05:41–08:06:02, exit 0)
npm run verify:mac:arm64
npm run verify:mac:sidecar
shasum -a 256 dist/AlgoCoach-0.2.0-arm64.{dmg,zip}
Result: ZIP Python and Java launched and the Gateway JAR was present.

EVIDENCE-196  installed app (08:05:30–08:06:05, exit 0)
hdiutil verify "$dmg"
hdiutil attach "$dmg" -readonly -nobrowse -noverify -mountpoint "$qa/mount"
ditto "$qa/mount/算法练习室.app" "$app"
hdiutil detach "$qa/mount"
ALGOCOACH_DESKTOP_BINARY="$app/Contents/MacOS/算法练习室" npm run verify:packaged-python
codesign -dv "$app"
Result: ARM64 app launched from the copy after ejecting the DMG, with FOCUS,
failed and passing samples, online submit disabled, and clean shutdown verified.
Ad-hoc signature only.
```

| Local artifact in `desktop/dist/` | Bytes | SHA-256 |
|---|---:|---|
| `AlgoCoach-0.2.0-arm64.dmg` | 380057042 | `bddf7c8bc33814bf979490a905cc204b73f5afb5bb56ccf0386701c785710bba` |
| `AlgoCoach-0.2.0-arm64.zip` | 382307677 | `1121693fb9a6c2e9b4af2c3a6806c8559ab5f1b23517fb9c0a9830a9aa77fd63` |

The tag workflow builds its own artifacts on GitHub runners. The local
hashes above do not describe those builds. Not tested locally: Intel Mac,
native Linux GUI, real-provider chat or Gatekeeper acceptance of a quarantined
download. Design approval and independent verification were not obtained.
