# TASK-2026-12-02-m-chip-optimization — tune the macOS arm64 runtime

Type: feature (platform optimization)
Tier: T3
Tooling: repo-native (omp, 2026-12-02)
Risk: medium
Design status: draft
Implementation: implemented
Verification: passed locally (macOS arm64; other Maven profiles inspected)
Evidence: unknown

## Objective

Use Netty's native macOS DNS configuration on Apple Silicon instead of
falling back to generic DNS discovery; make the existing arm64 package
verification reject a missing or wrong-architecture resolver.

## Acceptance conditions

- AC-1: the Gateway macOS arm64 build resolves the Netty native DNS resolver
  dependency with classifier `osx-aarch_64`; Linux and macOS x64 builds remain
  resolvable through their own dependency profiles.
- AC-2: the arm64 sidecar and Electron executable are native arm64, and the
  existing arm64 ZIP verifier checks the bundled Gateway's native classifier.
- AC-3: the managed Gateway/Agent smoke path passes with the native resolver
  present, and the packaged app's existing FOCUS/Python workflow remains green.
- AC-4: no x64 emulation flags, Rosetta-only runtime, unsafe renderer flags, or
  online telemetry is introduced.

## Scope

- Write scope: `backend/gateway/pom.xml`, `desktop/scripts/verify-macos-sidecar.mjs`,
  `desktop/README.md`, and this task record.
- Protected paths: release artifacts, runtime data, secrets, and workflows.
- Dependencies: Netty's already-transitive native DNS family; no new JS or
  Python package.

## Design decisions

1. Use Maven OS profiles with explicit macOS classifiers rather than a runtime
   architecture guess. This keeps Linux builds independent of macOS JNI jars
   and keeps Intel macOS packages native too.
2. Keep Electron's default Metal/hardware acceleration behavior. Do not add
   Chromium switches without a measured regression or a supported requirement.
3. Keep `package:mac:arm64`. Extend `verify:mac:sidecar`, which the release
   workflow already runs. Probe the Gateway JAR inside the extracted ZIP
   using the bundled Python; do not infer its content from the build host.

## Verification record

Environment: macOS 27.2.1 arm64; Homebrew OpenJDK 21.0.13.1; Node 26.13.1;
Bun 1.4.4; bundled CPython 3.12.13. Input fingerprint (SHA-256 over the
`shasum -a 256` output for Gateway POM, sidecar verifier and desktop README,
in that order): `64c523f827cad5eeaccdfc5d613e4768007c34e760c983f6ea3e586d9922c20b`.
Times below are UTC on the task date.

```text
EVIDENCE-197  final build and focused checks (08:44:02–08:45:48, exit 0)
backend/gateway/: JAVA_HOME=/opt/homebrew/opt/openjdk@21 mvn -B -Dtest=WebClientConfigTest,FullFlowIT package
desktop/: node --check scripts/verify-macos-sidecar.mjs
desktop/: JAVA_HOME=/opt/homebrew/opt/openjdk@21 node scripts/prepare-sidecar.mjs
desktop/: CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:arm64 -- --publish never
Result: 5 Gateway tests passed; production frontend, arm64 DMG and ZIP built.

EVIDENCE-198  Maven dependency profiles (08:44:18–08:44:21, exit 0)
backend/gateway/: mvn -B dependency:tree -Dincludes=io.netty:netty-resolver-dns-native-macos
Repeated with -P 'macos-x64-native-dns,!macos-arm64-native-dns' and
-P '!macos-arm64-native-dns,!macos-x64-native-dns' under the same JDK.
Result: arm64 only, x64 only, and no macOS resolver, respectively.
Intel and Linux were not executed on their own hardware.

EVIDENCE-199  negative package controls (08:44:41–08:44:49)
Repository root: node "$qa/scripts/verify-macos-sidecar.mjs" using temporary ZIPs
made with ditto -c -k --keepParent and real bundled Python. Each ZIP held a
fixture Gateway JAR with either no resolver or only the Intel classifier.
Result: exit 1 in both cases, with the expected resolver diagnostic.

EVIDENCE-200  active native resolver (08:44:52–08:45:10, exit 0)
desktop/: ALGOCOACH_SERVICE_ROOT="$PWD/sidecar-stage" LOGGING_LEVEL_IO_NETTY_RESOLVER_DNS=DEBUG npm run verify:services
desktop/: ALGOCOACH_SERVICE_ROOT="$PWD/sidecar-stage" npm run verify:conversation
Result: Netty logged MacOSDnsServerAddressStreamProvider: available; no native
fallback warning. Gateway/Agent health, isolated databases and local SSE passed.

EVIDENCE-201  final DMG and ZIP (08:45:19–08:46:03, exit 0)
desktop/: hdiutil verify dist/AlgoCoach-0.2.0-arm64.dmg
desktop/: read-only hdiutil attach, copy with ditto, then eject
desktop/: ALGOCOACH_DESKTOP_BINARY="$app/Contents/MacOS/算法练习室" npm run verify:packaged-python
desktop/: npm run verify:mac:arm64 && npm run verify:mac:sidecar
Result: native ARM64 app, isolated profile, FOCUS silence, failed/pass Python
samples and clean shutdown; extracted ZIP contained only the ARM64 DNS resolver.
```

Local artifacts under `desktop/dist/` (not the previously published v0.2.0 assets):

| File | Bytes | SHA-256 |
|---|---:|---|
| `AlgoCoach-0.2.0-arm64.dmg` | 380058793 | `7aa2dc5886af5fcb39013debedea65d1cec328ad50399f767b21060064371216` |
| `AlgoCoach-0.2.0-arm64.zip` | 382308345 | `7e7bf8ff45bcceb6d19e01a453e6780efdec685f35ca1ecf147fca5dced4c7b2` |

No performance or battery-life benchmark was run. Gatekeeper and real-provider
chat were out of scope. The existing release workflow invokes the strengthened
verifier on future builds; this revision was not run in CI or published.
