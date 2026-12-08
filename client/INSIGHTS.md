# Insights — client

Append-only. Written by the `engineering-insights` skill; rules, gate and entry format live in
`.claude/skills/engineering-insights/SKILL.md`.

## What Works

_None yet._

## What Doesn't Work

_None yet._
- **2026-11-01** · Don't key a "discard and reopen" editor by its content (`key={path}`) and don't reset a parent's
  copy of the child's dirty flag by hand. Reopening the same path keeps the same key, so React reuses the editor (the
  "discarded" text stays) while the parent already cleared its flag — the next navigation then drops the draft with no
  confirm. Give each open its own id in the key, and let only the editor clear the flag (an unmount cleanup)
  · ref: `src/app/repos/[repoId]/context/_components/ContextView/ContextView.tsx` (`newSeq`, `guard`)
- **2026-09-25** · Don't mount another `FindingsPanel` to reuse its list (e.g. in the trace drawer). Compose
  `FindingCard` + `visibleFindings` + `useFindingAction` instead, as `RunTraceDrawer/_components/FindingsSection`
  does. why: every panel adds its own `window` keydown listener for j/k and a/d, so each open panel reacts to
  one keypress and `a`/`d` would accept or dismiss a finding in each of them.
  · ref: `src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx`

- **2026-09-30** · Import `@devdigest/shared` TYPE-only in client code (`import type { … }`). A value
  import such as `SkillType.options` passes `pnpm typecheck` and `pnpm test` but fails `next build` with
  `Module not found: Can't resolve './contracts/knowledge.js'` — webpack can't map the vendored copy's `.js`
  specifiers to `.ts`. Need the enum values at runtime? Keep a client-side constant (see `SKILL_TYPES`).
  · ref: `src/components/skill-type-badge/constants.ts`
- **2026-12-08** · The same trap hit again: L06 `CaseEditor/helpers.ts` value-imported the Zod schema `EvalExpectation`.
  It passed 5 review rounds, `scripts/verify.mjs` and `pnpm verify:l06`, because none of them runs `next build`.
  Only the e2e "browser flows" CI job (`Build + start web`) caught it. Before a client PR, run `pnpm build`, or
  grep for `import {` without `type` from `"@devdigest/shared"`. · ref:
  `src/app/agents/[id]/evals/[caseId]/_components/CaseEditor/helpers.ts` (`toExpectation`)
- **2026-09-30** · Never run `pnpm build` while `pnpm dev` is serving from the same folder — why: both
  write `client/.next`; the build overwrites the dev server's output and every page then returns 500
  (pages-router error shell). Deleting `.next` does not recover it; only restarting `next dev` does.
  Verify a production build with the dev server stopped. · ref: `client/next.config.mjs`

- **2026-09-30** · Never give a grid column a bare `1fr` when its cell clips (`overflow: hidden` +
  ellipsis) — its grid min-width becomes 0, so once fixed columns fill a narrow container the column
  collapses to 0px: the row is in the DOM but invisible and unclickable (seen at a ~770px-wide main area in a
  Playwright replay of the e2e flows; CI's agent-browser viewport is wide enough not to hit it). Use
  `minmax(<floor>px, 1fr)` and let the container scroll (`overflowX: auto`).
  · ref: `src/app/repos/[repoId]/pulls/constants.ts` (`GRID`)

- **2026-10-01** · Supersedes 2026-10-01 (portal + stopPropagation wrapper): a wrapper that calls
  `e.stopPropagation()` on `onKeyDown` also hides the key from a `window` keydown listener, so an Escape
  pressed with focus INSIDE the dialog never closed it. Handle Escape in the wrapper's own `onKeyDown`, and keep
  the `window` listener only for focus outside the dialog. · ref: `src/app/skills/_components/DeleteSkillModal/DeleteSkillModal.tsx`,
  `src/app/repos/[repoId]/conventions/_components/ConventionsView/_components/CreateSkillModal/CreateSkillModal.tsx`

## Codebase Patterns

_None yet._
- **2026-09-25** · For any rich tooltip or popover, reuse `components/hover-card/HoverCard` (portal + fixed
  position) instead of an absolutely-positioned panel — why: `@devdigest/ui` has no Tooltip/Popover, and the
  PR list's `tableCard` has `overflow: hidden`, which clips absolute panels. Keep its `stopPropagation` on the
  card: React bubbles portal events through the COMPONENT tree, so a click inside the card would still reach
  `PRRow`'s `onClick` and navigate. · ref: `src/components/hover-card/HoverCard.tsx`, `src/app/repos/[repoId]/pulls/styles.ts`

- **2026-09-29** · The App Router here is a pure client-side router: every `src/app/**/page.tsx` is a
  client component that reads route params via `useParams()`, NOT the `params` prop; the root
  `src/app/layout.tsx` is the only server component and holds the only `metadata` export. Do not
  "fix" a page into `async function Page({ params })` — `params` is a Promise in Next 15 and the
  page's hooks (TanStack Query, `useTranslations`) would break. There are deliberately no
  `error.tsx` / `loading.tsx` / `not-found.tsx`, no route handlers and no server actions: the API is
  Fastify on :3001, and Next's own docs say to pick ONE data-fetching architecture and not mix them.
  · ref: `src/app/repos/[repoId]/pulls/[number]/page.tsx:28`

- **2026-09-30** · The kit's `Donut` hard-codes a `$` prefix and `toFixed(2)` — use recharts `PieChart`
  directly for counts (Skills → Stats). The kit `Toggle` takes no `aria-label`: wrap it in a `<label>` with
  visually hidden text so `getByRole('switch', { name })` works; the kit `Checkbox` is a
  `<button role="checkbox">` inside a `<label>`, so its label text is already the accessible name.
  · ref: `src/app/skills/[id]/_components/SkillDetail/_components/StatsTab/`

- **2026-09-30** · Skill Versions → Diff shows what EACH version changed (vN vs the previous
  snapshot, v1 vs an empty body), not "old vs current"; unchanged runs fold and an added/removed
  empty line renders as `⏎`. why: the server bumps the version on ANY raw body change
  (`isSkillContentChange`), so a stray trailing Enter in the body editor yields a version whose only
  change is one empty line — unreadable in an unfolded diff. · ref:
  `src/app/skills/[id]/_components/SkillDetail/_components/VersionsTab/_components/VersionDiff/helpers.ts`

- **2026-10-01** · Open a kit `Modal` from inside a clickable or dimmed element (a card with `onClick`
  or `opacity`) through `createPortal(…, document.body)` AND wrap it in a div that stops click/keydown
  propagation. why: the kit `Modal` is not portalled, so inline it inherits the parent's opacity; and
  React bubbles synthetic events through the COMPONENT tree even across a portal, so a click inside the
  modal still fires the card's `onClick`. · ref: `src/app/skills/_components/DeleteSkillModal/DeleteSkillModal.tsx`
- **2026-10-09** · To show route-specific content inside the shared diff viewer (e.g. a `FindingCard` under a
  code line), pass it through the generic `DiffAnnotationApi` (`content: ReactNode`, built by the route's
  `DiffTab`) — `src/components/diff-viewer` must not import from `src/app/**` (eslint components ↛ app), so it
  cannot import `FindingCard` itself. Anchoring mirrors comment threads: `lineKey("RIGHT", line)` +
  `partitionAnnotations`; unmatched items render in `UnanchoredAnnotations` · ref:
  `src/components/diff-viewer/annotations.ts`
- **2026-11-08** · A deep-link scroll to `?tab=diff&file=&line=` belongs in the OWNER above the list (`DiffTab`),
  never in `FileCard` (the flat list is swapped for smart-diff role groups, which remounts the cards). Wait until
  every query that inserts content above the target (comments, reviews, smart-diff) has settled; key the
  scroll-once guard on layout (`groups` | `flat`) + `path:line`; find the card by `[data-file-path]`; retry with a
  bounded `requestAnimationFrame` loop (`SCROLL_RETRY_FRAMES = 30`), because the card/group opens in a follow-up
  render that changes none of the effect's deps. Scrolling once before the layout settled landed ~16,000 px off ·
  ref: `src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx:38,79-83`,
  `src/components/diff-viewer/FileCard/FileCard.tsx:72`
- **2026-12-08** · After `router.replace` to a new id, a component keyed by that id (`key={saved.id}`) remounts and
  loses its mutation state, such as `run.error`. To carry a notice across the move, put it in the URL as a catalog
  key (`?runError=<key>`) and whitelist it on read, because the param is user-editable. Then hold it in state and
  `router.replace` the bare path, or a reload or Back shows a stale notice again · ref:
  `src/app/agents/[id]/evals/[caseId]/_components/CaseEditor/`

## Tool & Library Notes

_None yet._

- **2026-09-29** · Enabling Next.js `cacheComponents` would break the build as the client package is
  written today: `useParams` suspends for dynamic params not covered by `generateStaticParams`, and
  every page here reads params that way, so each would need a `<Suspense>` boundary above it. Check
  this before adopting the flag. · ref: https://nextjs.org/docs/app/api-reference/functions/use-params

- **2026-09-30** · vitest does not enforce `noUncheckedIndexedAccess`, `pnpm typecheck` does: `rows[i]` and
  `const [a] = arr` are `T | undefined` under tsc, so code green in vitest can still fail typecheck — run both.
  · ref: `client/tsconfig.json`

- **2026-09-30** · **Symptom:** the whole page scrolls into an empty band below the app shell
  (`document.documentElement.scrollHeight` > viewport) although every pane has its own `overflow: auto`.
  **Cause:** a visually-hidden `position: absolute` label (sr-only text for a kit `Toggle`) inside a list
  item with no positioned ancestor — its containing block is the page, so labels of items below the fold
  escape the scroll box. **Fix:** `position: relative` on the element wrapping the sr-only text. Find it by
  listing elements whose `getBoundingClientRect().bottom > innerHeight`.
  · ref: `src/app/skills/_components/SkillsWorkspace/_components/SkillsList/_components/SkillCard/styles.ts`

- **2026-10-01** · A native `<select>`'s option list was white-on-white in the dark theme. `color-scheme: dark`
  alone did NOT fix it on Windows Chromium: the popup takes its colours from the `<select>` element, and kit
  `SelectInput`'s select is `background: transparent` (the wrapper draws the box), so options fell back to
  white while inheriting the light `--text-primary`. Fix: style `select option` with `--bg-elevated` /
  `--text-primary` (kept `color-scheme` for scrollbars). Verify via `getComputedStyle(select.options[1])` —
  the open popup can't be screenshotted. · ref: `src/vendor/ui/styles.css`

- **2026-10-01** · Kit `SelectInput` renders a `<select>` with no accessible name (no `aria-label` prop), so RTL's
  `getByRole('combobox', { name })` / `getByLabelText` can't find it — select it with `getByDisplayValue("<selected option label>")`.
  · ref: `src/app/repos/[repoId]/conventions/_components/ConventionsView/_components/CreateSkillModal/CreateSkillModal.test.tsx`

- **2026-10-01** · Kit buttons default to `type="submit"`: `Toggle` rendered a bare `<button>`, so inside a
  `<form>` clicking a switch submitted the form (the create-skill modal saved the skill). `Toggle` now sets
  `type="button"`; check any other kit control you put inside a `<form>` the same way. · ref: `src/vendor/ui/primitives/Toggle.tsx`
- **2026-10-07** · `import/no-restricted-paths` (the client's layer boundaries) is configured as `"warn"`. So
  `pnpm lint` exits 0 even when boundary violations exist. Read the output and grep for `no-restricted-paths`;
  never trust the exit code. · ref: `eslint.config.mjs:45-46`
- **2026-10-09** · `@testing-library/user-event` is NOT a client dependency — write RTL tests with `fireEvent`
  (+ `waitFor`), as `IntentCard.test.tsx` and `DiffTab.test.tsx` do; importing `userEvent` fails both
  `pnpm typecheck` (TS2307) and vitest. Do not add the dependency as a side effect of a feature
  · ref: `client/package.json`
- **2026-11-08** · jsdom implements neither `Element.prototype.scrollIntoView` nor `window.matchMedia`, and the
  client has no global test setup that stubs them — assign a `vi.fn()` to `Element.prototype.scrollIntoView` and
  `vi.stubGlobal("matchMedia", …)` in the test file; `scroll.mock.contexts.at(-1)` is the element that was
  scrolled · ref: `src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx:114-124`
- **2026-12-05** · Keep a JSON or code sample (a placeholder, a skeleton) out of `messages/en/*.json`: next-intl parses
  `{`/`}` as ICU arguments, logs `INVALID_MESSAGE`, and the test still passes. Put it in the component's `constants.ts` ·
  ref: `src/app/agents/[id]/evals/[caseId]/_components/CaseEditor/_components/ExpectedOutput/constants.ts`
- **2026-12-05** · Kit `Textarea` and `FormField` (like `SelectInput` and `Toggle` above) do not give the field an
  accessible name. For `getByRole(..., { name })` or an axe check, use a native `<textarea aria-label>` or
  `TextInput aria-label` · ref: `src/app/agents/[id]/evals/[caseId]/_components/CaseEditor/`
- **2026-12-05** · The kit `LineChart` draws a missing value as 0 and expects series of equal length, so drop whole
  points with a null metric before you pass them in. `Sparkline` divides by `n-1` and needs 2+ points. The kit `Modal`
  renders two buttons named "Close", so use `getAllByRole("button", { name: "Close" })`. In jsdom, test a chart by
  `vi.mock("@devdigest/ui", …)`-ing `LineChart` and asserting on its `series` prop · ref:
  `src/app/eval/agents/[agentId]/_components/AgentEvalPage/`
- **2026-12-08** · TanStack Query 5 re-runs a `refetchInterval` callback only when its OWN query updates. A callback
  that reads another query (`qc.getQueryData(...)`) to decide whether to poll never starts polling by itself, and can
  stop at the wrong moment. Pass the flag in as a hook argument, taken from the other query's hook · ref:
  `src/lib/hooks/evals.ts` (`useAgentEvalCases`)

## Recurring Errors & Fixes

- **2026-09-30** · **Symptom:** `cd client && pnpm typecheck` fails with `error TS6053: File
  '.../client/.next/types/app/layout.ts' not found`, then passes on an immediate re-run, with no
  source change in between. **Cause:** `client/tsconfig.json` includes `.next/types/**/*.ts`, a
  Next-generated directory. A present-but-stale `.next` makes tsc list files that no longer exist;
  a fresh checkout has no `.next` at all, so the glob matches nothing and CI never sees this.
  **Fix:** re-run, or `rm -rf client/.next`. Do not chase it as a type error in `src/`.
  · ref: `client/tsconfig.json` (`include`)
- **2026-12-05** · **Symptom:** after adding a React Query hook to `FindingCard`, unrelated parent tests
  (`FindingsPanel.test.tsx`, `FindingsSection.test.tsx`) fail with "No QueryClient set", and new strings render as raw keys
  with only a `MISSING_MESSAGE` log. **Cause:** those tests render the card without a `QueryClientProvider` and with a
  messages object that lacks the new namespace; `next-intl` does not fail the test on a missing namespace. **Fix:** in each
  parent test, `vi.mock` the new hook module (or wrap it in a QueryClient) and add the namespace to the test messages.
  Before you add a hook, grep every `*.test.tsx` that renders the component · ref: `src/lib/hooks/evals.ts`,
  `FindingCard/_components/EvalCaseAction`


## Session Notes

### 2026-09-29 — architecture research for a React/frontend skill
Measured the package's actual shape (65 of 105 `.tsx` carry `"use client"`) and researched the
canon behind it. Sources and the synthesis live in `research_notes/Архитектура React и Next js/`
and `reports/Архитектура React и Next js.md` at the repo root. Headline: React publishes NO
official guidance on project structure, and the current Next.js docs ship as v16.3.x with
`middleware.ts` renamed to `proxy.ts` — so pre-2026 structural writing needs re-checking.

_None yet._

## Open Questions

_None yet._
- **2026-11-08** · Unverified code-review findings on the Project Context base (`42d7800`), out of PR Brief's scope
  (ledger R-13, R-14 in `.devdigest/plans/10-pr-brief.review.md`) — reproduce before fixing: the default commit
  message in `DocumentEditor.tsx:72` can exceed 200 chars for long paths; overlapping attachment mutations in
  `src/lib/hooks/project-context.ts:119` roll the cache back
