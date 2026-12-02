# TASK-2026-12-02-console-visual-language — adopt the measured cool-gray console language across the app

Type: refactor
Tier: T2
Tooling: repo-native (omp/commandcode, 2026-12-02)
Risk: medium
Design status: draft (approval by: unassigned — no human review yet)
Implementation: implemented
Verification: passed
Evidence: valid (EVIDENCE-192/193/194/195/196)

## Objective

Replace the previous warm-gray shell tokens with the measured cool-gray-blue console language and apply it to the whole app: one canvas, white hairline panels, 18/24px container radii, pill actions, a 272px labelled sidebar, and the 28/36 page-title hierarchy. Existing behavior, routes, storage, and API boundaries must not change.

## Acceptance conditions

- AC-1: Light tokens are canvas `#F9FAFD`, surface `#FFFFFF`, hairline `#E6E9EF`, accent `#5B58FF`, one hover shadow at `rgb(11 12 15 / 0.042)`; dark tokens remain readable. Verified by `index.css`, `tailwind.config.ts`, and the rendered light/dark screenshots.
- AC-2: Containers use 18px cards / 24px panels / 12px thumbnails / 6px tooltips; controls use 10px; buttons and nav rows are pills. Verified by the borderRadius token block and rendered components.
- AC-3: The labelled sidebar is 272px, its brand area is 84px, nav rows are 36px pills with a 20px 1.5-stroke icon at 8px; hover changes background and weight; active uses the neutral `line-100` fill. The workspace keeps its 68px rail. Verified by `Sidebar.tsx` and `/home` plus `/workspace` screenshots.
- AC-4: `PageShell` wide width is 1600px with 20/24px gutters; `PageHeader` renders a 28/36 title, optional inline icon, and pill actions; the decorative icon tile and header rule are removed. Verified by `PageShell.tsx`, `PageHeader.tsx`, and page screenshots.
- AC-5: `Button` and `Segmented` are 36px pills on desktop with a 44px touch target; primary hover only reduces opacity; secondary uses a `line-300` outline. Verified by the primitives and the rendered actions.
- AC-6: All nine routes remain free of horizontal overflow at 1440×900 and 390×844, the keyboard focus ring is visible, and dark mode still renders. Verified by the headless Chromium audit.
- AC-7: `docs/frontend.md` §3.0 records the new palette, geometry, type scale, and page skeleton.

## Scope

- Target entities: `MOD-LAYOUT`, `MOD-WORKSPACE-STYLE`, `MOD-TASKS`, `MOD-DOCS`.
- Write scope: `frontend/tailwind.config.ts`, `frontend/src/index.css`, `frontend/src/components/Common/{Button,PageHeader,PageShell,Segmented}.tsx`, `frontend/src/components/Layout/{AppShell,Header,MobileTabBar,Sidebar}.tsx`, `frontend/src/components/Layout/README.md`, `frontend/src/components/Learning/BlockCard.tsx`, `frontend/src/components/Chat/ChatPanel.tsx`, the main pages touched only for heading scale, `docs/frontend.md`, this record.
- Protected paths: none.
- Dependencies: existing Tailwind 3 theme extension, CSS variables, React Router shell; no package added.

## Design notes (design → code)

1. **Tokens first.** The measured palette, radii, type scale, tracking, and shadow live in `tailwind.config.ts` and `index.css`; changing a token updates every page instead of restyling each screen.
2. **Shell, not skin.** `Sidebar` is rebuilt around the 272/84/36-pill geometry; the workspace keeps its compact 68px rail because the editor needs the width. `PageShell` and `PageHeader` define the console masthead and width contract.
3. **Pill primitives.** `Button` and `Segmented` use full-round actions with 36px desktop and 44px touch heights; primary actions are the only dark fill, hover changes opacity only.
4. **Neutral state, one signal.** Nav selection uses `line-100` and weight; the accent is reserved for links, focus, active steps, and functional progress.
5. **No resting elevation.** Docked workspace panels lose their shadow; only floating panels, dialogs, and transient alerts keep the modal shadow.
6. **Typography discipline.** Page titles are 28/36, card titles 18/28, body 14/20; tracking is .4px/.5px/-.24px. Hard-coded `15px` headings were replaced with the shared 18px token.
7. **Mobile is a layout.** The desktop sidebar disappears below `md`; the existing 56px bottom bar keeps six targets, now with 12px labels and 20px icons.

## Trace table (code → design)

| Entity | Implementation | Verification |
|--------|----------------|--------------|
| `MOD-WORKSPACE-STYLE` | `tailwind.config.ts`, `index.css` tokens | rendered light/dark screenshots; tsc/build |
| `MOD-LAYOUT` | `Sidebar.tsx`, `PageShell.tsx`, `PageHeader.tsx`, `Header.tsx`, `MobileTabBar.tsx` | AppShell/Sidebar tests; 1440/390 audit |
| `MOD-TASKS` | `Button.tsx`, `Segmented.tsx`, page headings | 314 frontend tests; build |
| `MOD-DOCS` | `docs/frontend.md` §3.0 | link check |

## Verification

Environment: Linux 7.0.0-43-generic x64; Node v24.14.1; npm 11.17.0; Vitest 1.6.1 / jsdom; Chromium via the browser helper; local Gateway 8080 and Agent 8000 reachable. Input manifest: the 19 changed files below; aggregate digest `5bbb0f5c17e1ec089053cc980d9c478cef16dfad4b6314982a1c1c8c6de609a9` over sorted `sha256<two spaces>path` lines. This record is excluded from its own manifest.

```text
EVIDENCE-192  frontend typecheck
task: TASK-2026-12-02-console-visual-language
target_entities: MOD-WORKSPACE-STYLE, MOD-LAYOUT, MOD-TASKS
checker: tsc
command: npx tsc --noEmit
cwd: frontend/
started_at / finished_at: 2026-12-02T07:51:40Z / 2026-12-02T07:51:43Z
environment: Linux x64; node 24.14.1; npm 11.17.0
exit_code: 0 (expected 0)
result: passed
summary: no diagnostics
input_manifest: as the 19-file manifest; aggregate 5bbb0f5c…
artifacts: none
validity: valid
```

```text
EVIDENCE-193  frontend lint
task: TASK-2026-12-02-console-visual-language
target_entities: MOD-WORKSPACE-STYLE, MOD-LAYOUT, MOD-TASKS
checker: eslint
command: npm run lint
cwd: frontend/
started_at / finished_at: 2026-12-02T07:51:43Z / 2026-12-02T07:51:49Z
environment: Linux x64; node 24.14.1; npm 11.17.0
exit_code: 0 (expected 0)
result: passed
summary: no lint errors
input_manifest: as the 19-file manifest; aggregate 5bbb0f5c…
artifacts: none
validity: valid
```

```text
EVIDENCE-194  frontend tests
task: TASK-2026-12-02-console-visual-language
target_entities: MOD-WORKSPACE-STYLE, MOD-LAYOUT, MOD-TASKS
checker: vitest
command: npm test
cwd: frontend/
started_at / finished_at: 2026-12-02T07:52:03Z / 2026-12-02T07:52:07Z
environment: Linux x64; node 24.14.1; npm 11.17.0; Vitest 1.6.1 / jsdom
exit_code: 0 (expected 0)
result: passed
summary: 48 files, 314 tests passed
input_manifest: as the 19-file manifest; aggregate 5bbb0f5c…
artifacts: none
validity: valid
```

```text
EVIDENCE-195  frontend production build
task: TASK-2026-12-02-console-visual-language
target_entities: MOD-WORKSPACE-STYLE, MOD-LAYOUT, MOD-TASKS
checker: vite
command: npm run build
cwd: frontend/
started_at / finished_at: 2026-12-02T07:52:20Z / 2026-12-02T07:52:28Z
environment: Linux x64; node 24.14.1; npm 11.17.0; Vite 5.4.21
exit_code: 0 (expected 0)
result: passed
summary: tsc + Vite production build completed; only the pre-existing chunk-size warning
input_manifest: as the 19-file manifest; aggregate 5bbb0f5c…
artifacts: frontend/dist/
validity: valid
```

```text
EVIDENCE-196  rendered audit
task: TASK-2026-12-02-console-visual-language
target_entities: MOD-LAYOUT, MOD-WORKSPACE-STYLE
checker: headless Chromium
command: browser audit at 1440x900 and 390x844 over /home, /learning/dashboard, /workspace, /progress, /knowledge, /knowledge/graph, /notebook, /settings, /settings/platforms
cwd: repository root
started_at / finished_at: 2026-12-02T07:47:00Z / 2026-12-02T07:50:30Z
environment: Linux x64; Chromium; Vite dev server 5173; local Gateway 8080 and Agent 8000
exit_code: 0 (expected 0)
result: passed
summary: no route exceeded the viewport width at either size; keyboard pass showed a 2px focus ring on every reached control; light and dark shells rendered; screenshots reviewed
input_manifest: as the 19-file manifest; aggregate 5bbb0f5c…
artifacts: session-local /tmp/a-*.png (not committed)
validity: valid
```
