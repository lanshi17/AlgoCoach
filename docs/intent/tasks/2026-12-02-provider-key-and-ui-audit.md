# TASK-2026-12-02-provider-key-and-ui-audit — repair provider key entry and audit the desktop UI

Type: bugfix + verification automation
Tier: T2
Tooling: repo-native
Risk: low
Design status: draft
Implementation: implemented
Verification: passed locally; release checks tracked on GitHub
Evidence: unknown (not independently reviewed)

## Root cause

The Provider form rendered the API key input only when
`providerDraft.protocol !== 'ollama'`. A fresh or untouched install uses the
default local Ollama provider, so the settings page showed no key field at all.
Users had to discover the preset selector before a key could be typed.

## Acceptance

- AC-1: the API key input is present for the default Ollama provider, accepts
  text, and saves to session storage for its preset without being written to
  the provider metadata.
- AC-2: cloud presets keep their existing per-provider key isolation.
- AC-3: a packaged UI audit drives every sidebar route, dashboard modes, the
  local FOCUS/practice/review flow, notebook save and reopen, provider key
  lifecycle, platform login fields, theme toggle, and a 390px layout without
  horizontal overflow.
- AC-4: focused type, lint, and test checks pass after the final edit.

Scope: `frontend/src/pages/SettingsPage.tsx`, its focused test, the test
setup storage shim, `desktop/scripts/verify-ui.mjs`, the desktop command and
README. No backend contract, secrets, workflow, or release changes.

## Verification record

macOS 27.2.1 arm64, Node 26.13.1, Electron 39.8.10. Input fingerprint: SHA-256
over `shasum -a 256` output for `SettingsPage.tsx`, `SettingsPage.test.tsx`,
`test/setup.ts`, `verify-ui.mjs`, desktop `package.json`, and desktop `README.md`
in that order: `0a2ee1c8e0f53ddd7fbaa7b6173467615550de67b45eca6c1a19cf7d531e18bb`.
Times below are UTC on the task date.

```text
EVIDENCE-211  focused provider checks (12:02:22–12:02:25, exit 0)
frontend/: npx tsc --noEmit
frontend/: npx vitest run src/pages/SettingsPage.test.tsx src/pages/KnowledgeBasePage.test.tsx
Result: 17 tests passed, including the new default-provider key entry test.
The first run exposed a Node 26 test-environment defect: its global
`localStorage` shadows jsdom's storage. A test setup shim now prefers jsdom's
internal Storage instance so existing Storage.prototype failure mocks still work.

EVIDENCE-212  packaged audit (12:11:12–12:11:39, exit 0)
desktop/: CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:arm64 -- --publish never (built 12:03:33)
desktop/: npm run verify:ui
Result: 7 sidebar routes, dashboard modes, FOCUS failed/pass samples and review,
notebook save/reopen, default and cloud Provider key entry plus isolation,
platform login fields, theme toggle, and 390px route fit passed. No console
errors were reported. Screenshots were written to a temporary directory.

EVIDENCE-213  full frontend suite (12:10:57–12:11:03, exit 0)
frontend/: npx tsc --noEmit && npm run lint && npm test
Result: 49 files, 322 tests passed.

EVIDENCE-214  desktop contracts (12:10:32–12:10:35, exit 0)
desktop/: node --check main.mjs services.mjs server.mjs vector-runtime.mjs scripts/*.mjs
desktop/: node --test tests/*.test.mjs
desktop/README.md and this record: python3 ../scripts/check-docs-links.py
Result: 6 desktop tests passed; documentation references valid.

EVIDENCE-215  v0.2.3 package (12:23:11–12:24:00; checks 12:24:05–12:24:46, exit 0)
desktop/: CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:arm64 -- --publish never
desktop/: npm run verify:mac:arm64 && npm run verify:mac:sidecar
desktop/: hdiutil verify dist/AlgoCoach-0.2.3-arm64.dmg
desktop/: npm run verify:ui
Result: DMG 291,349,687 bytes, SHA-256
93438aead262725f7ba822a662dbcba3c02d8efda5ab89b6c43dc0b171e380ce;
ZIP 292,593,215 bytes, SHA-256
dc5fa2a6f205e46e3d51815437378d018b542d1d00b84d2bd864c80fd8953da9.
Packaged UI audit passed on this exact build.
```

Not exercised: a live cloud model chat (no credentials), a real platform login
save (would call LeetCode), or the knowledge component download on this build.
The component install/restart path was previously verified locally for v0.2.2.
