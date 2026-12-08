# Insights — server

Append-only. Written by the `engineering-insights` skill; rules, gate and entry format live in
`.claude/skills/engineering-insights/SKILL.md`. repo-intel lessons go to `src/modules/repo-intel/INSIGHTS.md`.

## What Works

_None yet._

## What Doesn't Work

- **2026-09-29** · Never write `import * as t from '../../db/schema.js'` just to spell
  `typeof t.repos.$inferSelect` — import the alias from `src/db/rows.ts` instead. why: static analysis
  cannot tell that namespace import is type-only, so it counts as a VALUE import of the data layer and
  trips `sql-only-in-repository` / `domain-files-are-pure`. The same shape between `helpers.ts` and
  `repository.ts` also fabricates a dependency CYCLE (helpers →(type) repository →(value) helpers) that
  `no-circular` reports. Fixing 5 files this way took `pnpm arch` from 35 violations to 23.
  · ref: `src/db/rows.ts`, `src/modules/repos/helpers.ts`

_None yet._
- **2026-09-24** · Don't verify run-level UI (timeline, trace drawer, cost/tokens) on seeded data — why:
  `seed.ts` inserts a review for PR #482 but no `agent_runs` / `run_traces`, so those surfaces render empty;
  run a real review via `./scripts/dev.sh` instead. · ref: `src/db/seed.ts`
- **2026-09-30** · To amend a not-yet-applied migration, don't delete its `.sql` and re-run
  `pnpm db:generate` — change the schema and generate a FOLLOW-UP migration instead. why: drizzle-kit
  keeps the entry in `meta/_journal.json` and `meta/NNNN_snapshot.json`, so after the delete the journal
  points at a missing file and the next generate diffs against the stale snapshot; `drizzle-kit drop` is
  interactive and hand-editing `meta/` is forbidden. Recovery used: restore the `.sql` byte-for-byte,
  then generate. · ref: `src/db/migrations/0011_puzzling_amazoness.sql`, `0012_hesitant_the_captain.sql`
- **2026-09-30** · Don't trust a zip's central-directory sizes as the zip-bomb guard — they are
  self-declared. `NodeZipReader.readZip` also sums the bytes inflation actually produced (plus
  `inflateRawSync({ maxOutputLength })` per entry); without it, headers that under-report passed the 2 MB
  total and decoded ~50 MB. · ref: `src/adapters/archive/index.ts`, `test/archive-adapter.test.ts`
- **2026-10-07** · Don't use `GitClient.readFile(repo, path)` to read a file "as of a PR" (a spec or plan
  linked from the PR body) — it reads `join(clonePath, path)` from the clone's WORKING TREE, i.e. the
  shallow (CLONE_DEPTH=1) default-branch checkout, with no ref parameter and no traversal guard. A file
  added or changed by the PR is missing or stale there. Read it at `pull.headSha` through a ref-aware
  method instead (GitHub contents API `?ref=`), and normalise the path first. · ref:
  `src/adapters/git/simple-git.ts:129`
- **2026-11-01** · Don't feed files of an imported repo into an LLM prompt through `GitClient.readFile` without
  an lstat check — it follows symlinks, so a committed `docs/x.md` → `~/.devdigest/secrets.json` link sends local
  secrets to the model. Reject symlinks and paths resolving outside the clone, as the repo-intel walker does —
  why: `readFile(join(clonePath, path))` has neither guard · ref: `src/adapters/git/simple-git.ts:129`,
  `src/modules/repo-intel/pipeline/walk.ts:89`
- **2026-11-01** · Don't pass an existing branch name to `GitHubClient.commitFiles` unless you mean to discard
  it — when the branch exists it calls `updateRef({ force: true })` with a commit parented on the BASE, silently
  replacing that branch's history. Generate a fresh branch name per commit (e.g. suffix a timestamp) · ref:
  `src/adapters/github/octokit.ts:279`, `:324`
- **2026-11-01** · Don't treat a green `pnpm typecheck` as proof that a changed `reviewer-core` / `shared` signature
  is safe for the server — `tsconfig.json` includes only `src/**/*.ts`, so `test/**` is never typechecked and an
  old-shape fixture (e.g. `specs: ['…']` after `specs` became `{path,text}[]`) fails only when vitest runs it.
  Grep `server/test` for the changed name, then run the unit lane · ref: `tsconfig.json:29`,
  `test/prompt-callers.test.ts`
- **2026-11-01** · Supersedes 2026-11-01 (the `commitFiles` entry above): on an existing branch `commitFiles`
  parents the commit on THAT branch's tip, so it is a fast-forward — history is lost only if someone pushes
  between its `getRef` and `updateRef({ force: true })`. The real trap: it silently adds a commit to whatever
  branch already has the name. Pass `createOnly: true` when the branch must be new — it rejects with
  `{ status: 409, code: 'branch_exists' }` before any write · ref: `src/adapters/github/octokit.ts` (`commitFiles`)
- **2026-11-01** · **Symptom:** an integration test reads `GET /runs/:id/trace` right after `waitForPrRuns` and
  gets `{"error":{"code":"not_found","message":"Run trace not found"}}` — intermittently, more often the more work a
  run does. **Cause:** `ReviewRunExecutor.runOneAgent` calls `completeAgentRun` (status `done`, which is all
  `waitForPrRuns` polls) BEFORE it builds and saves the trace. **Fix:** in the test, poll the trace route until 200
  (see `contextRun` in `test/reviews.it.test.ts`) · ref: `src/modules/reviews/run-executor.ts` (`completeAgentRun`
  → `saveRunTrace`), `test/helpers/runs.ts`
- **2026-11-08** · Don't treat a `withTimeout` race around `completeStructured` as cancellation — the LLM port has
  no abort signal (`StructuredRequest` carries only `timeoutMs`), so after the deadline the request keeps running
  and billing, and resolves later. Hold the per-PR lock until the underlying promise settles, flag the run
  `abandoned` so a late result is never persisted, and set `committed` right before the final DB write so the
  deadline cannot answer 502 for a row that is stored · ref: `src/vendor/shared/adapters.ts:55`,
  `src/modules/brief/service.ts:125-136,235`
- **2026-11-08** · A "worst case" token-budget test can pass without the final shrink guard ever running: with the
  real `brief.system.md` the per-section caps alone fit 8,000 tokens. To prove the guard, force it (an oversized
  `system` of ≈ 2,000 tokens) and assert what ONLY the guard produces — the listed document paths are gone,
  diff-stats has no `[… truncated]` — not `truncated` flags the section's own cap already set (they pass with the
  guard deleted) · ref: `test/brief-helpers.test.ts` ("D-2 guard fires")

## Codebase Patterns

- **2026-09-29** · A repo function that must compose into a `db.transaction()` takes `DbOrTx`,
  not `Db` (`src/db/client.ts` exports `Tx` and `DbOrTx`). Drizzle’s transaction handle is a
  `PgTransaction`, not assignable to `PostgresJsDatabase`, so a `Db`-typed parameter cannot accept `tx`.
  Pattern: keep the single-statement functions, add a wrapper that opens the transaction and passes
  `tx` to both. · ref: `src/modules/reviews/repository/review.repo.ts` (`insertReviewWithFindings`)
## Codebase Patterns

_None yet._
- **2026-09-29** · Backend layering is now MACHINE-checked, not prose: `pnpm arch` (dependency-cruiser,
  `.dependency-cruiser.cjs`, 13 ring rules) plus `test/architecture.test.ts`, which runs the same config in
  the unit lane. `.dependency-cruiser-known-violations.json` is a debt LEDGER for `polling`/`settings`/
  `workspace` (+2 `adapters → repo-intel/constants` inversions) — entries may only be removed, and a PR that
  grows it is wrong. Those modules' inline-SQL routes are debt, NOT a pattern to copy; `pulls` was migrated
  out of that set as the worked example. why: the same rules had been prose in `AGENTS.md` and were violated
  ~30 times. · ref: `.dependency-cruiser.cjs`, `.claude/skills/onion-architecture/`
- **2026-09-29** · Ring-boundary rules live in ONE place. `eslint.config.mjs` used to carry three
  `import/no-restricted-paths` zones at `warn` (so CI never failed on them); they were folded into the
  dependency-cruiser ruleset, which also expresses what ESLint could not — routes ↛ persistence, SQL only in
  a repository, SDKs only in adapters, and the `type-only` carve-out. Don't re-add zones to ESLint; two
  half-overlapping definitions drift invisibly. · ref: `eslint.config.mjs`, `.dependency-cruiser.cjs`
- **2026-09-29** · A service is ring 2 and cannot import Fastify, so it cannot use `app.log`. Pass a
  callback (`type WarnFn = (meta, msg) => void`, bound in `routes.ts`) or use `platform/run-logger.ts`.
  Importing `FastifyBaseLogger` as a type to satisfy the checker keeps the coupling and only hides it.
  This is the main friction when extracting a service from a route handler — `pulls/routes.ts` had 6
  `app.log.warn` calls. · ref: `src/modules/pulls/service.ts`
- **2026-09-24** · Run cost is already computed; don't re-implement pricing — read `outcome.costUsd` in
  `run-executor.ts` (destructure at ~L213 drops it) and persist it. why: `d45ab0d` removed only the
  `agent_runs.cost_usd` column + contract fields; `reviewer-core` still returns `ReviewOutcome.costUsd`
  (OpenRouter `usage.cost` → `PriceBook` → `adapters/llm/pricing.ts`). · ref: `src/modules/reviews/run-executor.ts:213`
- **2026-09-24** · Runs of one "Run Review" click share no id — `runReview` inserts one `agent_runs` row per
  agent with nothing linking them, so "the latest review" can't be queried; add a column (plan: `batch_id`)
  instead of guessing with a `ran_at` time window. `multi_agent_runs` has no FK from `agent_runs` and belongs
  to a later lesson. · ref: `src/modules/reviews/service.ts:117-129`, `src/db/schema/runs.ts`
- **2026-09-25** · To scope anything to "the latest review" on the PR list, use `latestReviewIdsByPr`
  (`pulls/findings.ts`): the newest run's `batch_id` → the reviews whose `run_id` is in it, falling back to the
  PR's newest review — why: seeded PR #482's review has `run_id = null` and there are no runs, so a strict batch
  join returns nothing and the FINDINGS column would read "—". The cost column has no such fallback (legacy → `null`).
  · ref: `src/modules/pulls/findings.ts`, `src/modules/pulls/routes.ts`
- **2026-09-25** · Supersedes 2026-09-25: the PR list's COST and FINDINGS are PR totals over ALL runs and
  reviews (`totalReviewCost`, `openFindingsByPr`); `latestReviewIdsByPr` and `PrMeta.latest_review_ids` are
  gone. Don't reintroduce a "latest batch" scope for list columns — why: the user reads the list as "what this
  PR has cost / what is still open", and a clean LLM re-run (same agent, same diff, `findings: []`, grounding
  `0/0`) made earlier findings look deleted. Only SCORE stays latest-review. · ref: `src/modules/pulls/cost.ts`

- **2026-09-30** · To find runs whose prompt carried a skill, test the trace document with
  `run_traces.trace @> jsonb_build_object('prompt_assembly', jsonb_build_object('skill_blocks',
  jsonb_build_array(jsonb_build_object('skill_id', <uuid col>::text))))` — why: `skill_blocks[].skill_id` is
  a JSON string, so without `::text` the uuid never matches; a run with no trace yields NULL, which
  `count(*) filter (where …)` treats as false, so a LEFT JOIN is safe. · ref: `src/modules/skills/repository.ts`
- **2026-10-07** · Any test that runs a review (`POST /pulls/:id/review`) must inject an `llm.openrouter`
  mock (`MockLLMProvider` with `structuredBySchema: { PrIntentClassification: … }`) even if the agent under
  test uses openai — why: the run first derives intent with the `review_intent` feature model (OpenRouter),
  and without an override the container reads the dev's real `~/.devdigest/secrets.json`, so the test makes
  a paid, non-deterministic call. · ref: `test/reviews.it.test.ts`, `src/modules/intent/service.ts`
- **2026-10-07** · Keep a module's pure logic in `helpers.ts` / `constants.ts` only — `DOMAIN_FILES` in
  `.dependency-cruiser.cjs` admits just those two names (plus three `pulls` files), so a pure sibling such as
  `intent/references.ts` imported from `helpers.ts` breaks `domain-files-are-pure`. Extend the regex
  deliberately if a split is really needed. · ref: `.dependency-cruiser.cjs:36`
- **2026-10-09** · Put a pure function that another module will reuse INSIDE the consuming module, not in a
  new module — `no-cross-module-imports` lets a sibling import only `constants.ts` / `types.ts`, so a
  `smart-diff/helpers.ts` would be unreachable from `reviews` (the L08 pre-prompt filter's home). The Smart
  Diff classifier is `reviews/smart-diff.ts`, added to `DOMAIN_FILES` so `pnpm arch` enforces its purity —
  why: a named rule file outside that regex is silently unchecked · ref: `src/modules/reviews/smart-diff.ts`,
  `.dependency-cruiser.cjs:36`
- **2026-10-09** · Smart Diff classifies a bare `config.ts` as `core`: the wiring rule `*.config.*` needs a dot
  on BOTH sides of `config`. Keep it that way — e2e flow `05-pr-diff` clicks `src/config.ts` and relies on the
  core group being expanded by default (docs/boilerplate start collapsed) · ref: `src/modules/reviews/constants.ts`
  (`SMART_DIFF_RULES`), `test/reviews-smart-diff.test.ts`
- **2026-11-07** · Do not rely on `PrDetail.linked_issue` outside the live GitHub path: only
  `resolveLinkedIssue` fills it, from the FIRST `#N` anywhere in the body (the closing keyword is optional, so
  "see #12" counts); the persisted-detail fallback in `pulls/service.ts` never sets it. A feature that feeds
  the linked issue to a model must report it as missing, not empty, when there is no token — why: the regex is
  `(?:closes|fixes|resolves)?\s*#(\d+)` · ref: `src/adapters/github/octokit.ts:142-150`,
  `src/modules/pulls/service.ts:220-251`
- **2026-11-08** · Enforce a hard input budget with a final measure-and-shrink guard over the RENDERED request, not
  with per-part caps alone — the caps can sum past the budget once no optional part (documents) is left to drop.
  Shrink in a fixed order (listed paths → "+N more", then the largest block) and re-cut each block with ITS OWN cap
  function (`diffSection` keeps whole lines + "… +N files"; `capSection` elsewhere), then update `sections` /
  `inputs` · ref: `src/modules/brief/helpers.ts` (`buildBriefInput`, `addBlock`)
- **2026-11-08** · `domain-files-are-pure` forbids a `helpers.ts` / `constants.ts` from importing ANOTHER module's
  `types.ts` — its allow-list is `@devdigest/shared`, zod, reviewer-core, `platform/errors` and sibling domain files;
  the "other modules' `types.ts` are importable" exception of `no-cross-module-imports` helps services only. For a
  shape pure code needs, use the `@devdigest/shared` contract or keep a local type — why: two de-duplications of
  brief/project-context types (ledger R-84/R-85) failed `pnpm arch` · ref: `.dependency-cruiser.cjs:173-182`
- **2026-12-05** · A review never persists its PR diff — `ReviewRunExecutor` loads it live from the clone on every run.
  Any feature that needs "the diff a finding was born from" (eval cases, replays) must COPY the hunks at capture time;
  after a force-push or a moved PR head it cannot be rebuilt — why: findings store only file + lines · ref:
  `src/modules/reviews/run-executor.ts:97`
- **2026-12-05** · An agent version snapshots linked skill IDS, not skill versions; `skill_versions` bump separately. A skill
  body edit leaves the agent version unchanged, so anything keyed only on `agents.version` (eval run history, "v6 → v7"
  compare) silently misses skill changes — record skill versions alongside · ref: `src/modules/agents/repository.ts:187`,
  `src/db/schema/skills.ts:34`
- **2026-12-05** · A pure helper shared by two modules' `helpers.ts` goes in `src/modules/_shared/<name>.ts` and MUST be
  added to `DOMAIN_FILES` in `.dependency-cruiser.cjs`: `domain-files-are-pure` forbids a domain file from importing
  `_shared/*` that is not a domain file itself · ref: `src/modules/_shared/skill-block.ts`, `.dependency-cruiser.cjs:37`
- **2026-12-05** · Don't trust `parseUnifiedDiff` file paths for unusual diffs. It takes ANY line starting with `+++ ` as a
  file header, including an added line inside a hunk whose content begins with `++ `, so that file's path is overwritten.
  It also leaves git-quoted paths (non-ASCII names) as `"b/…"` with the quotes. Code that splits a raw diff by file must
  key sections on `diff --git` plus the `+++` line before the first `@@`, as the evals helpers do. The parser itself is
  NOT fixed yet (pre-existing) · ref: `src/adapters/git/diff-parser.ts:41`, `src/modules/evals/helpers.ts`
  (`normalizeDiffPath`)
- **2026-12-08** · A long run that writes a derived value back to a row the user can edit, such as an eval
  case's `last_result`, must key the write on the revision it read (`WHERE revision = ?`). The edit must clear
  that value. Otherwise a run that started before an edit stamps the new text with an old result.
  why: R-43 · ref: `src/modules/evals/repository.ts` (`updateCase`, `setLastResult`)
- **2026-12-08** · In a hand-written diff (no `diff --git` lines), do not trust the line counts in `@@ -a,b +c,d @@`:
  people and the editor's own placeholder (`@@ -10,6 +10,7 @@` above one added line) get them wrong. A split
  driven only by the counts swallowed the next file. Rule used: a `--- `/`+++ ` pair followed by `@@` always starts
  a file; the counts only decide the ambiguous in-hunk `-- x` / `++ y` case. why: R-52
  · ref: `src/modules/evals/helpers.ts` (`sections`)
- **2026-12-08** · `POST /findings/:id/eval-case` answers 422 with `code: validation_error` for EVERY reason a
  finding cannot become a case: not decided, no diff, no lines. The client cannot tell them apart, so it shows
  one generic catalog line (accepted deviation R-49). A specific message per reason needs a distinct error code
  per reason here first · ref: `src/modules/evals/helpers.ts` (`findingExpectation`), `service.ts:145`,
  `client/.../FindingCard/_components/EvalCaseAction/`

## Tool & Library Notes

_None yet._
- **2026-10-10** · Pin the output language in every LLM system prompt ("write every text field in English") —
  OpenRouter `deepseek/deepseek-v4-flash` returned the whole intent (summary, scope, risk labels) in Chinese for
  an English PR when `intent.system.md` set no language. After editing any `src/prompts/*.md`, restart the API:
  `loadPromptTemplate` caches templates in-process and tsx watch does not reload on `.md` · ref:
  `src/prompts/intent.system.md`, `src/platform/prompts.ts:21`, `test/intent-helpers.test.ts`
- **2026-09-29** · dependency-cruiser's PROGRAMMATIC api does not validate unless you pass
  `validate: true` explicitly — the CLI sets it for you. Without it `summary.violations` is silently `[]`
  and an architecture test passes while proving nothing. Call it as
  `cruise(['src'], { ...config.options, ruleSet: config, validate: true })`. It is also ESM-only: `require()`
  throws `ERR_PACKAGE_PATH_NOT_EXPORTED`. · ref: `test/architecture.test.ts`
- **2026-09-29** · For depcruise on this repo, `tsConfig: { fileName: 'tsconfig.json' }` +
  `tsPreCompilationDeps: true` are both mandatory: the first resolves `.js` specifiers back to `.ts` and
  follows the tsconfig `paths` aliases, the second supplies the `type-only` dependency flag. Aliased packages
  (`@devdigest/shared`, `@devdigest/reviewer-core`) resolve with `dependencyTypes: ['undetermined']`, so write
  rules against the resolved `path`, never `dependencyTypes: ['npm']`. Baseline flow:
  `pnpm arch:baseline` writes the ledger, `pnpm arch` honours it via `--ignore-known`.
  · ref: `.dependency-cruiser.cjs`

- **2026-09-30** · Drizzle 0.38 leaves column names UNQUALIFIED inside a `` sql`…` `` fragment when the outer
  select has a single table: a correlated `` sql`(select count(*) … where ${t.agentSkills.enabled})` `` inside
  `db.select().from(t.agents)` renders `"enabled"` and Postgres fails with `column reference "enabled" is
  ambiguous` (500 on every `/agents` route). Use a grouped subquery (`.groupBy().as('x')`) + `.leftJoin(...)`
  instead — with a join Drizzle qualifies columns. · ref: `src/modules/agents/repository.ts`

- **2026-09-30** · VS Code (bundled TypeScript 6) flags `tsconfig.json` with "The common source directory
  of 'tsconfig.json' is '..'. The 'rootDir' setting must be explicitly set" while `pnpm typecheck` (tsc 5.7)
  passes — the `paths` alias to `../reviewer-core/src` pulls sources outside `server/`. `rootDir: ".."` fixes
  it without changing TS 5's computed output layout. · ref: `tsconfig.json`

- **2026-10-01** · When one schema change ADDS and DROPS columns of the same table, `pnpm db:generate` stops on an
  interactive "created or renamed from another column?" prompt, which a non-interactive shell cannot answer. Split
  it: first keep the old column and generate (adds only), then delete it and generate again (drop only).
  · ref: `src/db/migrations/0013_ancient_nightshade.sql`, `0014_eager_human_fly.sql`

- **2026-10-07** · `*.it.test.ts` files guard themselves with `dockerAvailable() ? describe : describe.skip`, so with
  Docker Desktop stopped `pnpm exec vitest run .it.test` still EXITS 0 — the only sign is `N skipped` in the summary.
  Read the skipped count (or `docker info`) before calling the integration lane green. · ref: `test/helpers/pg.ts`, `test/conventions.it.test.ts`
- **2026-11-08** · GitHub's issues endpoint also answers for pull-request numbers — check `IssueMeta.is_pull_request`
  (set by `octokit.getIssue` from the `pull_request` field) before treating `#N` as a linked issue · ref:
  `src/adapters/github/octokit.ts` (`getIssue`), `src/modules/brief/service.ts` (`loadIssue`)
- **2026-11-08** · Size a per-attempt LLM timeout from the remaining deadline as
  `remaining / ((maxRetries + 1) × TRANSPORT_ATTEMPTS)` with `TRANSPORT_ATTEMPTS = 2`: `withRetry` never retries a
  `TimeoutError` (only 429 / 5xx / ECONNRESET / ETIMEDOUT / ENOTFOUND), while the OpenRouter provider repeats a
  stalled request once (`STALL_RETRIES = 1`). Dividing by 4 HTTP tries instead cut each attempt to ~14 s (ledger
  R-62) · ref: `src/platform/resilience.ts:40-43`, `src/modules/brief/constants.ts:44`,
  `reviewer-core/src/llm/openrouter.ts:44`
- **2026-11-08** · `@fastify/rate-limit` is registered only when `config.nodeEnv !== 'test'`, so a route's own
  `config.rateLimit` does nothing in tests — a test that expects 429 must build the app with a non-test `nodeEnv`
  from `loadConfig` · ref: `src/app.ts:94-96`
- **2026-11-08** · Provider keys come from `~/.devdigest/secrets.json`, else `process.env` under fixed names
  (`OPENAI_API_KEY`, `OPENROUTER_API_KEY`); `process.env` is filled by `dotenv/config` from `server/.env` (the cwd of
  `pnpm dev`), never the repo-root `.env`. `tsx watch` does not restart on a `.env` edit — touch `src/server.ts` ·
  ref: `src/platform/config.ts:1`, `src/modules/settings/constants.ts:9-11`, `src/adapters/secrets/local.ts`
- **2026-11-08** · Keep whole-generation deadline tests at ≥ 1.5 s: under 1 s, `collect` (real Postgres in
  testcontainers) can outlast the deadline, so the stall lands outside the model call or the write the test
  targets and the assertion flakes · ref: `test/brief.it.test.ts:291`
- **2026-12-05** · For ONE limit shared by two routes, do not rely on `config.rateLimit.groupId` (`@fastify/rate-limit`
  11.0.0): each route with an object `config.rateLimit` gets its own `LocalStore` via `store.child()`, and `groupId` is
  only appended to the key, so two routes still have two separate counters. Instead, build one
  `app.createRateLimit({...})` in the module's register function and call it from a `preHandler` on both routes. Guard it
  with `?.`, because the plugin is not registered under test (see the 2026-11-08 entry) · ref:
  `node_modules/@fastify/rate-limit/index.js:142-149`, `store/LocalStore.js:46-48`

## Recurring Errors & Fixes

- **2026-09-29** · **Symptom:** 6 tests in `test/indexer-pipeline.test.ts` fail on Windows with
  `ENOENT: no such file or directory` on a path under `%TEMP%`. **Cause:** the local `writeFileAt` helper
  derived the parent directory with `full.lastIndexOf('/')`, but `join()` emits `\` on Windows, so the
  search returned -1 and `mkdir` never ran. **Fix:** `dirname(full)` from `node:path`. The same helper in
  `test/indexer-walk.test.ts` hid the bug — `slice(0, -1)` quietly created a junk directory and the test
  still passed. Never split a path by hand; `dirname`/`basename` are platform-correct.

- **2026-10-01** · **Symptom:** a review of a freshly imported open PR approves with "No diff was provided"; the
  Live log says `Diff ready — 0 changed file(s)`. **Cause:** `loadDiff` first tries `git diff base head` in the
  depth-1 clone, which lacks the PR head commit, then falls back to `pr_files` — and those are written only by
  `PullsService.detail` (`GET /pulls/:id`), not by the list import. **Fix:** open the PR detail page (or
  `GET /pulls/:id`) before running a review; a run started straight from the API after `POST /repos/:id/refresh`
  reviews nothing. · ref: `src/modules/reviews/diff-loader.ts`, `src/modules/pulls/service.ts` (`detail`)

- **2026-10-02** · **Symptom:** a review run ends within seconds as `failed` with `error: null`, and
  `GET /runs/:id/trace` returns 404. **Cause:** `pnpm dev` is `tsx watch`, so saving any server or reviewer-core file
  (or `git switch`) restarts the API mid-run, and `reapStaleRuns` marks the orphaned run failed on boot. **Fix:** don't
  edit sources or switch branches while a live run is in flight; re-run it afterwards. · ref: `src/modules/reviews/service.ts` (`reapStaleRuns`)

## Recurring Errors & Fixes

- **2026-09-23** · **Symptom:** `dev.sh` logs "applying migrations" and `pnpm db:migrate` / `db:seed` exit 0,
  yet the DB has no tables → API fails with `relation "users" does not exist` (Windows).
  **Cause:** the CLI guard `import.meta.url === \`file://${process.argv[1]}\`` never matches on Windows
  (`D:\...` + raw spaces vs `file:///D:/...%20...`), so the body is skipped silently.
  **Fix:** compare with `pathToFileURL(process.argv[1]).href`; use the same guard for any new CLI entrypoint.
  · ref: `src/db/migrate.ts`, `src/db/seed.ts`
- **2026-09-24** · **Symptom:** on Windows the unit lane shows 6 failures in `test/indexer-pipeline.test.ts`
  (`ENOENT … repo-intel-full-*\src\util.ts`), unrelated to your change. **Cause:** the test's file-writer
  finds the parent dir with `full.lastIndexOf('/')`, but `full` is a backslash path on Windows, so `mkdir` is
  skipped. Passes on Linux CI. **Fix:** treat as pre-existing when judging your diff (or split with
  `path.dirname`). · ref: `test/indexer-pipeline.test.ts:142`

- **2026-09-25** · **Symptom:** "findings disappeared". A re-run of the same agent on the same diff shows
  `approved` / 0 findings while the previous run found some. **Cause:** usually the model, not the code:
  OpenRouter `deepseek-v4-flash` answers differently even at `temperature: 0` (`reviewer-core/src/llm/openrouter.ts:72`).
  **Fix:** check first — `GET /runs/:id/trace` → `raw_output.findings` and `stats.grounding`. `0/0` means the
  model returned none; `k/N` with k < N means grounding dropped N−k. Only the second case is a code question.
  · ref: `src/modules/reviews/routes.ts` (`GET /runs/:id/trace`)
- **2026-10-24** · **Symptom:** on Windows the repo index says `status: full`, yet `file_edges` is empty
  (`stats->>'edgesWritten' = 0`, no `graphFailed`), every `references.decl_file` is NULL, `file_rank` is flat and
  `GET /pulls/:id/blast` shows 0 callers for every PR. **Cause:** `toRel()` in the depgraph adapter returned
  `path.relative` output with `\`, while the `files` set it filters against is POSIX — every edge was dropped
  silently (the adapter never throws, so nothing marks the index partial). **Fix:** normalise with
  `.split(sep).join('/')` (done), then `POST /repos/:id/resync`. Check `edgesWritten` in `repo_index_state.stats`
  whenever blast/rank output looks empty. · ref: `src/adapters/depgraph/index.ts` (`toRel`), `test/depgraph-adapter.test.ts`
- **2026-10-24** · **Symptom:** a `DepCruiseGraph.buildEdges` test on an `os.tmpdir()` fixture returns `[]` on Windows
  even with correct code. **Cause:** dependency-cruiser joins cwd with the absolute root, so a root on another drive
  (`C:\…\Temp` vs repo on `D:`) becomes `D:\…\server\C:\…` → ENOENT, swallowed by the adapter's catch. **Fix:**
  create depgraph fixtures under `process.cwd()` and remove them in `afterAll`. · ref: `test/depgraph-adapter.test.ts`
- **2026-12-08** · **Symptom:** unrelated integration tests fail with `Cannot create property 'length' on number '0'`
  once a test double that extends `MockLLMProvider` is added. **Cause:** the subclass declared a numeric field
  `calls`, which shadows the base class's `calls` array. **Fix:** give counters on `MockLLMProvider` subclasses a
  name of their own (for example `reached`). · ref: `test/evals-runs.it.test.ts` (`TestLLM`), `src/adapters/mocks.ts`

## Session Notes

_None yet._

### 2026-09-29 — onion-architecture skill + ring enforcement
Added `.claude/skills/onion-architecture/`, `server/.dependency-cruiser.cjs` (13 rules) with a committed
baseline, `test/architecture.test.ts`, `reviewer-core/test/purity.test.ts`, and a CI step in
`server-unit.yml`. Migrated `pulls` from a 357-line route-only module to routes(59)/service/repository with
zero test edits; baseline went 20 → 16.
Baseline-testing the skill on subagents: agents already get ports and layering right in modules that HAVE a
service/repository, and get it wrong by copying the neighbouring broken module — one justified inline SQL
with "this module deliberately has no service.ts/repository.ts: its convention is a thin route that talks to
container.db". The failure mode is contagion from existing violations, not ignorance.

### 2026-10-09 — Smart Diff (L04)
Classifier + `GET /pulls/:id/smart-diff` in `reviews` (pure `smart-diff.ts`, rules in `constants.ts`, no LLM
call). Placement and the `config.ts` → core decision recorded under Codebase Patterns.

### 2026-11-01 — Project Context spec (research only)
Drafted `specs/2026-11-01-project-context.md`. Two traps for reading repo docs into prompts and committing
edits back are recorded under What Doesn't Work (symlink-following `readFile`, force `updateRef`).

### 2026-11-08 — PR Brief (L05, /run-plan)
New `modules/brief` (one `completeStructured` on `risk_brief`, 8,000-token budget, SHA-bound cache, per-PR lock).
Deadline/abort, budget-guard and test-design lessons recorded under What Doesn't Work, Codebase Patterns and Tool &
Library Notes; unverified base-branch findings under Open Questions.

## Open Questions

- **2026-10-09** · `test/reviews.it.test.ts` › "skills (L02): an agent with no skills gets no skills section and
  null skill_blocks" failed once in a full `pnpm exec vitest run .it.test` run (Windows, Docker up), then passed
  alone and on a full rerun. Error text was not captured — next time save the failure output; suspect
  parallel-file load / timing rather than the code under test · ref: `test/reviews.it.test.ts`
- **2026-10-09** · Same pattern, different file: a later full `.it.test` run failed `test/intent.it.test.ts:277`
  ("a review with no stored intent derives it ONCE…", `TypeError: … reading 'map'` on `first.log`), then passed
  alone and on rerun. Not file-specific — look at shared timing (SSE/run-log completion vs. assertion) under load
  · ref: `test/intent.it.test.ts:277`
- **2026-11-08** · Unverified code-review findings on the Project Context base (`42d7800`), left out of PR Brief's
  scope (ledger R-11…R-18 in `.devdigest/plans/10-pr-brief.review.md`) — reproduce each before fixing:
  concurrent PUT delete-then-insert → 23505 (`src/modules/project-context/repository.ts:58`); a retried
  `createOnly` commit → `branch_exists` plus an orphan branch (`src/adapters/github/octokit.ts:307`);
  `setAttachments` skips the roots / `node_modules` check (`project-context/service.ts:156`); the `'unreadable'`
  sentinel can match a client `base_version` (`:322`); rescan duplicates `resyncRepo`, races clone jobs and walks
  the clone twice (`:116-120`)
