# TASK-2026-12-02-clipboard-shortcuts — restore copy and paste in the desktop app

Type: bugfix
Tier: T2
Tooling: repo-native
Risk: low
Design status: draft
Implementation: implemented
Verification: passed locally; release checks tracked on GitHub
Evidence: unknown (not independently reviewed)

## Root cause

The packaged Electron app replaced the default menu with a custom template that
had no Edit menu. On macOS, Cmd+C / Cmd+V / Cmd+X / Cmd+A are provided by native
menu roles; without them, text inputs such as the Provider API key field cannot
paste from the clipboard. The app also registered no context menu for editable
fields, so right-click had no paste action.

## Acceptance

- AC-1: the application menu exposes native cut, copy, paste and select-all
  roles, so standard clipboard shortcuts work in text fields.
- AC-2: editable fields provide a right-click menu with enabled cut/copy/paste
  and select-all actions.
- AC-3: `menu.mjs` ships inside the packaged `app.asar`, and the packaged UI
  audit pastes into the Provider key field successfully.
- AC-4: desktop syntax checks and tests pass after the final edit.

Scope: `desktop/menu.mjs`, `desktop/main.mjs`, `desktop/package.json`,
`desktop/tests/menu.test.mjs`, the UI audit paste step, and this record.
No provider, gateway, or secret handling changes.

## Verification

macOS 27.2.1 arm64, Node 26.13.1, Electron 39.8.10. Times are UTC.

```text
EVIDENCE-216  menu and package build (12:42:04–12:42:52, exit 0)
desktop/: node --check menu.mjs
desktop/: node --test tests/menu.test.mjs — 2 passed
desktop/: CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:arm64 -- --publish never
Result: menu module packaged; DMG and ZIP built.

EVIDENCE-217  packaged clipboard audit (12:43:17–12:43:45, exit 0)
desktop/: npm run verify:ui
Result: granted clipboard permission, wrote a test value, selected the Provider
API key field, invoked paste, and confirmed the field value matched. All prior
route and workflow checks also passed with no console errors.

EVIDENCE-218  desktop contracts (12:44:03–12:44:06, exit 0)
desktop/: node --check on all desktop modules/scripts
desktop/: node --test tests/*.test.mjs — 8 passed
desktop/: npx asar list dist/mac-arm64/.../app.asar | grep '/menu.mjs'
Result: /main.mjs and /menu.mjs are present in the packaged archive.

EVIDENCE-219  v0.2.4 package (12:47:31–12:48:19; checks 12:48:25–12:49:04, exit 0)
desktop/: CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac:arm64 -- --publish never
desktop/: npm run verify:mac:arm64 && npm run verify:mac:sidecar
desktop/: hdiutil verify dist/AlgoCoach-0.2.4-arm64.dmg
desktop/: npm run verify:ui
Result: DMG 291,347,404 bytes, SHA-256
b7b87dcba90edda650c5277fb7d5cc437428242429045e34fcac98c9a9cc71f9;
ZIP 292,593,873 bytes, SHA-256
8f245d1ea53aed4458706e68b395ee884534baf35943f1779d4fcc496d265470.
Packaged clipboard, route and workflow audit passed on this exact build.
```

Not exercised: an OS-level Cmd+V keystroke through macOS Accessibility events;
the menu-role unit test and packaged paste command cover the two halves of that
path.
