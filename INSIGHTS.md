# Insights — cross-package

Append-only. Written by the `engineering-insights` skill; rules, gate and entry format live in
`.claude/skills/engineering-insights/SKILL.md`. Package-specific lessons go to `<package>/INSIGHTS.md`.

## What Works

_None yet._
- **2026-09-24** · Before planning a lesson feature, check remote branches for prior implementations —
  why: `main` is reset to the starter (`c6af1e4`), but e.g. run cost exists on `origin/full-functionality`
  (spec `git show 5406a0a:specs/01-run-cost-badge.md`, code `73b3849`/`641abb2`), `origin/lesson-1-lab/run-cost`,
  `origin/feat/review-cost`. Use as reference only; they disagree on design. · ref: `git branch -r`
- **2026-11-01** · To get "what changed since point X" on an UNCOMMITTED tree, with no commit, stash or
  index change: copy the real index (`git rev-parse --git-path index`) to a temp file, then run
  `GIT_INDEX_FILE=<copy> git add -A && git write-tree`. This snapshots tracked + untracked files (ignored ones
  excluded) as a tree object in `.git/objects`; later `git diff-tree -r --name-status <snapTree> <nowTree>`
  lists exactly that round's files. It takes 0.18 s on this repo. `git diff` cannot do it (it shows
  everything since the merge-base), and `git stash create` misses untracked files · ref: `scripts/tree-snapshot.mjs`

## What Doesn't Work

- **2026-09-23** · Don't reset the local stack with `docker compose down -v` — why: `-v` drops the
  `devdigest_pgdata` volume with every imported repo and review; the root README suggests it,
  `e2e/README.md` forbids it. For a clean DB in tests run `./scripts/e2e.sh` (ephemeral Postgres).
  · ref: `docker-compose.yml`

- **2026-09-29** · A `PreToolUse` Bash hook must NOT match a gated command by bare substring
  (`/\bgh\s+pr\s+create\b/` over the whole command) — why: the tool_input is a shell LINE, so it
  also fires on `echo "gh pr create"`, on writing docs that mention the command, and on the hook's
  own tests, denying them with a confusing reason. Blank out quoted spans, split on `&&`/`||`/`;`/
  `|`/newline, strip `VAR=x` prefixes, and require a statement to BEGIN with the command.
  · ref: `.claude/skills/pr-self-review/scripts/gate.mjs` (`classify`)

- **2026-09-29** · In a review pipeline, apply inline suppression BEFORE the fail-fast gate, not
  only in the final report — why: `checks.mjs` decided `early_exit` on raw findings, so one
  accepted fixture credential in `gate.test.mjs` made every later run stop before the skill
  fan-out, silently disabling the whole review. Shared helper: `decideEarlyExit()`.
  · ref: `.claude/skills/pr-self-review/scripts/checks.mjs`

- **2026-10-07** · Do NOT build the PR body file and run `gh pr create --body-file <f>` in ONE Bash call
  (`node -e '…write f…' && gh pr create --body-file f`). Why: the PreToolUse gate reads `--body-file` BEFORE
  the command runs, sees the old or missing file, and denies with "must carry the self-review section".
  Write the body file in one call, then run `gh pr create` in a separate call.
  · ref: `.claude/skills/pr-self-review/scripts/gate.mjs:45-49`
- **2026-10-24** · Don't start the next lesson's pipeline on top of the previous lesson's UNCOMMITTED work (L05 Blast
  Radius ran over untracked L04 `mcp/`): `scripts/diff-index.mjs` lists both features (111 files), every reviewer
  needs a hand-written scope list, and `plan-verifier` cannot tell which `mcp/` edits belong to which plan (rows end
  NOT VERIFIABLE). Commit the previous lesson (or at least snapshot it) and branch before running `planner` —
  why: the reviewers diff against `origin/main` + working tree · ref: `.devdigest/plans/08-blast-radius.diff-index.md`
- **2026-11-01** · The `<!-- RATIONALE -->` marker does NOT shrink what `implementer` / `plan-verifier` read: `Read`
  returns the whole file (L05 P5 read all 40.8 KB of `08-blast-radius.md`, appendix included), and nothing enforces
  the planner's "body ≤ ~20 KB" — the 07 / 08 plan bodies were 50 / 40 KB. Every phase run then re-sends that plan on
  every turn. Keep the rationale in a separate file and hand each phase only its slice of the plan — why: a marker
  is a prompt hint, not a tool limit · ref: `.claude/agents/implementer.md` → "Before the first edit"
- **2026-11-01** · Don't judge a past agent run against today's `.claude/agents/*`, skills or `AGENTS.md` — they
  change between lessons. A retro of the 2026-10-24 L05 run claimed the verifier "re-ran tests despite a `verify:`
  record", but `verify.mjs` and the `verify:` input only arrived on 2026-11-01. Read the docs as of the run start:
  `git show "$(git rev-list -1 --before=<start> HEAD)":<path>`; `workflow-retro` lists the drifted files in its
  facts header · ref: `.claude/skills/workflow-retro/SKILL.md` (step 3)
- **2026-11-08** · Don't append a `/run-plan` amendment after the `<!-- RATIONALE -->` marker, although the template
  heading says "appended to the plan file" — `scripts/plan.mjs` (`lint`, `slice`) reads only the body above the
  marker, so the new phase is invisible and `slice <phase>` fails. Insert it immediately BEFORE the marker (Write
  the text to a scratch file, then splice it in) · ref: `scripts/plan.mjs:16,32`,
  `.claude/skills/run-plan/references/templates.md:109`
- **2026-11-08** · Don't pass the base branch as the target of the `code-review` skill (`/code-review
  origin/feat/x`): it reviews THAT branch against `main`, not the feature on top of it (8 of 18 round-1 findings
  were base-branch code). Write the feature diff to a patch file (`git diff <base> > <scratchpad>/feat.patch`) and
  pass its path · ref: `.devdigest/plans/10-pr-brief.review.md` (R-11…R-18)
- **2026-11-08** · Don't expect background `implementer` / `architecture-reviewer` runs to write their `out:` report
  — in the 10-pr-brief run most handed back "not written … my instructions said to hand back via SubagentHandback",
  so architecture-reviewer deltas lost their `previous:` report from round 3 on. Only `plan-verifier`, whose
  definition says the report file is "the only file you write", wrote every one. Until the definitions say the same,
  save each hand-back yourself and check the file exists before passing it as `previous:` · ref:
  `.claude/agents/implementer.md:54`, `.claude/agents/architecture-reviewer.md:58`,
  `.devdigest/retros/2026-11-07-e9e4faa5.md`
- **2026-11-22** · Don't trust a content-only skill eval (no `tools` in the case) for rules that live in the skill's
  `references/` — `skillContent()` inlines every `references/*.md` into the system prompt, while a real Claude Code
  session loads only the SKILL.md body and reads references on demand. Put must-follow rules in the SKILL.md body, and
  give such cases `tools` + `cwd` (production-style loading) · ref: `evals/src/artifacts/load.ts` (`skillContent`),
  `evals/src/tasks.ts` (`skillTask`)
- **2026-11-22** · Don't read an A/B on `evals/agents/architecture-reviewer` as "the effect of dropping the quoted rule":
  its cases expect rule ids (`inward-only-dependencies`, `di-discipline`, `reviewer-core-zero-io`,
  `reviewer-core-ground-findings-gate`) and a `PASS/FAIL` gate that the real agent never emits (it uses `FE-*` / `ON-*` /
  `X-*` ids and `CLEAN | FINDINGS | INCOMPLETE | BLOCKED`), so those practices fail at baseline (0/2) before any edit;
  `evals/agents/architecture-reviewer-lite/` also targets an agent that does not exist in `.claude/agents/`. Rewrite the
  practices against the agent's real vocabulary first · ref: `evals/agents/architecture-reviewer/architecture-reviewer.cases.ts`,
  `.claude/agents/architecture-reviewer.md:103-148`
- **2026-11-22** · In a workflow `trace` case, do not `expectFilesRead` a file whose CONTENT root `AGENTS.md` already
  states (e.g. both `vendor/shared` copies, `mcp/src/contracts.ts`) — the model answers correctly from context without
  opening it (routing-v1: 0/2 on reads, 2/2 correct answers); assert it with `expectText`. Keep `expectFilesRead` for what
  only a Read can deliver: package `AGENTS.md` and docs routed from it. Likewise no `expectSkills` when the prompt forbids
  the action the skill's trigger is conditioned on ("invoke onion-architecture before ADDING code" + "код не пиши")
  · ref: `evals/workflow/claude-md-routing.cases.ts`, `evals/results/repeat-routing-v1.json`
- **2026-11-23** · Supersedes 2026-11-22 (only its "lite agent does not exist" part): `.claude/agents/architecture-reviewer-lite.md`
  now exists — a copy whose frontmatter matches the original except `name`/`description` (so `agentTools()` gives both the
  same tools), with only the citation relaxed (Step 2 allows findings outside the rule table, Step 3 no longer demands a
  quoted rule, rule id `—` allowed). The case-vocabulary trap still stands: before reading the A/B, rewrite the checkout
  practices to the documented ids — `R2 ring2-no-http` for the `fastify` import under `modules/<m>/`, and note that
  `R4 no-concrete-adapters-outside-composition` lists only adapter client classes, so `new PgCheckoutRepository()` in
  a service has no exact rule id and even the strict agent may leave it uncited — plus severities CRITICAL/WARNING/
  SUGGESTION and the status `CLEAN | FINDINGS | INCOMPLETE | BLOCKED` instead of PASS/FAIL · ref:
  `.claude/skills/onion-architecture/references/rules.md` (R2, R4), `evals/agents/architecture-reviewer/architecture-reviewer.cases.ts`

## Codebase Patterns

- **2026-09-29** · Agent instructions live in `AGENTS.md`; the `CLAUDE.md` beside it is a one-line
  `@AGENTS.md` import stub — edit `AGENTS.md`, never the stub. Both are committed in all five places
  (root, `server/`, `client/`, `reviewer-core/`, `e2e/`). A real symlink was rejected: this repo has
  `core.symlinks=false`, so on any Windows clone without Developer Mode a committed symlink checks out
  as a text file whose only content is `AGENTS.md`, and Claude Code reads THAT as the instructions
  while the real `AGENTS.md` never loads (`CLAUDE.md` wins precedence over `AGENTS.md`).
  · ref: `AGENTS.md:10`

- **2026-09-29** · Project-owned skills live in `.claude/skills/<name>/` exactly like vendored ones,
  but are deliberately absent from `skills-lock.json` — that lock file tracks only GitHub-sourced
  skills, so adding an entry for a local skill would make the sync tool try to overwrite it. Register
  a new one by adding a row to the `.claude/skills/README.md` catalog instead, marking it
  "Project-owned (not vendored)" as `engineering-insights` and `frontend-ui-architecture` do.
  · ref: `skills-lock.json`, `.claude/skills/README.md`

- **2026-09-29** · Test layout is MIXED across packages: `server/` and `reviewer-core/` keep tests in a
  top-level `test/` dir, while `client/` colocates `*.test.tsx` inside `src/`. A `find <pkg>/src -name
  '*.test.ts'` therefore returns nothing for the server and reads as zero coverage — it is actually 18 unit
  + 6 `*.it.test.ts` integration tests. Count from the package root, not from `src/`. · ref: `TESTING.md`

- **2026-09-29** · Supersedes the standing claim that `server/package.json` is skip-worktree:
  `git ls-files -v | grep '^[sS]'` returns nothing, and edits to it show up in `git status` normally.
  Two places still assert otherwise — root `AGENTS.md` → Gotchas and a comment in
  `.github/workflows/server-unit.yml`. Verify the flag before trusting either; the note cost a detour
  when adding a `lint` script. · ref: `AGENTS.md` (Gotchas)

- **2026-09-29** · Decide whether a skill is editable by grepping the ROOT `skills-lock.json` — there
  is no `.claude/skills-lock.json`. Do NOT trust the `AGENTS.md` "Do not touch" list, which still
  names only `engineering-insights` and `onion-architecture` as project-owned: only 6 of the 13
  installed folders are vendored, and `frontend-ui-architecture`, `mermaid-diagram`,
  `react-best-practices`, `react-testing-library` and `security` are unlocked and editable too. The
  lock is not an inventory either — `architecture-patterns` and `github-workflow-automation` are
  locked but have no folder at all. · ref: `skills-lock.json`, `AGENTS.md` (Do not touch)

- **2026-09-30** · A skill with `disable-model-invocation: true` (now `pr-self-review`) cannot be run by the
  agent through the Skill tool, so hook messages must say "ask the user to run `/pr-self-review`", not "run
  /pr-self-review" — otherwise the agent tries, fails and improvises the steps by hand. The gate's deny texts
  use the `CANNOT_INVOKE` wording and `gate.test.mjs` asserts it on all deny paths.
  · ref: `.claude/skills/pr-self-review/scripts/gate.mjs`

- **2026-09-30** · A CI job's log is not readable without auth (`/actions/jobs/<id>/logs` → 403) and `gh`
  is not installed here, but the public API still gives the failing STEP and annotations:
  `curl https://api.github.com/repos/AslanovRustam/dev-digest/actions/jobs/<id>` (steps + conclusions) and
  `/check-runs/<id>/annotations`. Use that to pick what to reproduce locally. · ref: `.github/workflows/`
- **2026-10-07** · `routing.md` has no glob for `server/test/**` or `reviewer-core/test/**`. Backend test files
  therefore route to NO skill in `/pr-self-review`, planner or implementer. Only `client/src/**/*.test.tsx` gets
  `react-testing-library`. For a backend test, take the skills of the production file it tests. Adding a route
  means changing both `routing.md` and `ROUTES` in `scripts/collect.mjs`. · ref: `.claude/skills/pr-self-review/references/routing.md`
- **2026-10-19** · An MCP "run review" tool must start and then poll, not block. `POST /pulls/:id/review` returns
  `{runs:[{run_id,…}]}` right away and runs `executor.executeRuns` fire-and-forget, so a run can take minutes
  (one LLM call per diff chunk). The API has no `GET /runs/:id` and no "findings by run id" route: findings come
  from `GET /pulls/:id/reviews`, filtered on `review.run_id`, and status from `GET /pulls/:id/runs`. Add a run-scoped
  route instead of filtering in the MCP layer. · ref: `server/src/modules/reviews/service.ts:136`, `server/src/modules/reviews/routes.ts:130`
- **2026-10-23** · A new top-level package needs main-session edits that `implementer` is denied (`.claude/**`):
  - `routing.md` + `ROUTES` in `collect.mjs`;
  - a `touches(/^<pkg>\//)` block in `pr-self-review/scripts/checks.mjs`;
  - `CI_TRIGGER_GLOBS` plus the `INV-CI-BLIND` rationale text in `invariants.mjs`;
  - the `test-writer`/`doc-writer` allow (and gate-test deny) lists in `.claude/hooks/agent-guard.mjs`, plus its test and `.claude/agents/README.md`;
  - the routing table AND the frontmatter `description` in `engineering-insights/SKILL.md`.
  Missing any one of them silently leaves the package unreviewed or unwritable. · ref: `.claude/skills/pr-self-review/scripts/checks.mjs:32`
- **2026-10-23** · `scripts/diff-index.mjs` has TWO package lists: `PACKAGES` (grouping) and the regex in
  `inArchitectureScope` (what architecture-reviewer reads). Adding a package to `PACKAGES` only still drops its
  `src/**` from the "Architecture scope" list, and a reviewer fed only the index skips it. That happened with `mcp/`.
  · ref: `scripts/diff-index.mjs:13`, `scripts/diff-index.mjs:38`
- **2026-10-31** · `planner` is now `implementation-planner`: entries above that cite `.claude/agents/planner.md`
  or "run `planner`" mean `.claude/agents/implementation-planner.md`. Renaming any agent takes three edits at once:
  - the file name;
  - its `name:` (the wiring test asserts `name` === basename);
  - the `wired` map in `.claude/hooks/agent-guard.test.mjs` (`deepEqual` over every agent).

  Then start a NEW session, because the current one keeps offering the old name. A rename plus a body rewrite falls under
  git's 50% similarity (`git diff -M HEAD` shows delete + add), so commit the pure `git mv` first, as in the
  2026-09-29 rename entry. · ref: `.claude/hooks/agent-guard.test.mjs:257`

- **2026-11-21** · Port every `server/src/vendor/shared` contract edit into `client/src/vendor/shared` right away —
  the client copy has already lost 5 files' worth (`adapters.ts`, `contracts/{eval-ci,knowledge,productionize,trace}.ts`).
  The one that bites at runtime: `provider` is `'openai' | 'anthropic' | 'openrouter'` in server
  (`productionize.ts:36`, `adapters.ts:83`) but only `openai | anthropic` in client, so a client Zod parse can reject an
  `openrouter` value from the API; server also has `AgentManifest`, `CiFailOn`, `sessionId` that client lacks. Found with
  `diff -rq client/src/vendor/shared server/src/vendor/shared` (the dependency-checker `[copy-diverged]` flag only lists
  file names, open the diff to see which are contracts vs comments — `trace.ts` is comments only). · ref:
  `client/src/vendor/shared/contracts/productionize.ts:36`
- **2026-12-05** · Supersedes 2026-11-21: the client copy does NOT lack those files — `adapters.ts` and
  `contracts/{eval-ci,knowledge,productionize,trace}.ts` all exist in `client/src/vendor/shared`, but all five DIFFER
  from server. For a contract edit there, diff the pair first and merge the change into the client file by hand rather
  than copying the server file over it · ref: `diff -rq client/src/vendor/shared
  server/src/vendor/shared`

## Tool & Library Notes

_None yet._
- **2026-09-24** · `gh` CLI is not installed on this dev machine (neither Git Bash nor PowerShell PATH) — to
  open a PR, push the branch and hand over `https://github.com/AslanovRustam/dev-digest/pull/new/<branch>`
  with a ready description, instead of failing on `gh pr create`. · ref: `git remote -v`
- **2026-09-24** · Supersedes 2026-09-24: `origin` is a FORK of `ai-agentic-engineering-neo/dev-digest`, and
  `…/pull/new/<branch>` defaults the PR base to that public course repo (PR #212 landed there by mistake).
  Hand over `https://github.com/AslanovRustam/dev-digest/compare/main...<branch>?expand=1` so the base stays
  in the fork. The studio lists PRs only for repos added in it — a PR on the parent never shows under the
  fork. · ref: `GET https://api.github.com/repos/AslanovRustam/dev-digest` → `parent`
- **2026-09-25** · Many source files are CRLF (e.g. both `vendor/shared/contracts/platform.ts`). A scripted
  `node`/`sed` replace with `\n`-joined anchors reports "anchor missing": normalise `\r\n` first and restore it
  on write, or use the Edit tool. When a quoted bash heredoc feeds a JS template literal, regex escapes like
  `\(` are lost, which silently made a `queryByText(/3 finding\(s\)/)` assertion vacuous — grep the written
  file afterwards. · ref: `client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.test.tsx`

- **2026-09-29** · Renaming a tracked file while re-creating the old name in the SAME commit destroys
  git's rename detection — it pairs additions only with deletions, so `git mv CLAUDE.md AGENTS.md`
  plus a new `CLAUDE.md` stub is recorded as modify+add and `git log --follow AGENTS.md` returns
  nothing. Commit the pure rename first, the file at the old path second. Check with
  `git diff --cached --stat -M` before committing: it must print `CLAUDE.md => AGENTS.md`.
  · ref: commits `c595b2b` then `6cdea4b`
- **2026-09-29** · Web research: `WebFetch` cannot read `medium.com` posts (HTTP 403 every time) and
  `web.archive.org` is refused outright ("Claude Code is unable to fetch from web.archive.org"); the usual
  mirrors are dead too (`freedium.cfd` → DNS `ENOTFOUND`, `scribe.rip/@user/slug` → 404). So a verbatim quote
  from a Medium-hosted source (e.g. Dan Abramov's 2019 disclaimer on "Presentational and Container
  Components") cannot be verified automatically — cite the search-index extract plus secondary sources and
  mark the quote unverified instead of reconstructing it. Same for talk/slide-format posts such as
  `tkdodo.eu/blog/thinking-in-react-query`: `WebFetch` returns only page chrome, no transcript.
  · ref: `research_notes/Архитектура React и Next js/03-business-logic-hooks-services-domain.md`

- **2026-09-29** · Research subagents inherit this repo's `AGENTS.md`, including the mandate to invoke
  `engineering-insights` — so a web-research agent will append to `INSIGHTS.md` on its own initiative
  and hand back a "one process note for you" about it. Two of five did exactly that. When spawning
  agents for work that should touch no project files, say so explicitly in the prompt, and diff
  `INSIGHTS.md` before committing. · ref: `.claude/skills/engineering-insights/SKILL.md`

- **2026-09-29** · In `sed`, the `s` delimiter also escapes alternation: with `s|...|...|`, a `\|`
  inside the pattern means a literal pipe, NOT BRE alternation, so `s|^## \(A\.\|B\.\)|### \1|`
  silently matches nothing and exits 0. Use a different delimiter (`s@…@…@`) when the pattern needs
  `\|`, or reach for python. Symptom is a rewrite that reports success and changes nothing.

- **2026-09-29** · Second hit of the heredoc-escape trap, now in Python: inside a `python - <<'PY'` heredoc a
  non-raw string turns `\1` into chr(1) and `\|` into a SyntaxWarning, so text written to a .md file
  silently gains control characters that the terminal renders as nothing. Use raw strings, or build
  backslashes via chr(92). Verify afterwards with `cat -A` or a codepoint scan, not by eyeballing.
  · ref: this file, the sed-delimiter entry above

- **2026-10-01** · Piping API JSON into Python on this Windows machine (`curl … | python -c "json.load(sys.stdin)"`) decodes
  stdin as cp1251: non-ASCII text (—, →) is mangled and string lengths differ from the stored value, which looks
  like data corruption but isn't. Prefix `PYTHONIOENCODING=utf8` (or wrap `sys.stdin.buffer` in a utf-8
  `TextIOWrapper`) before comparing API data with files.

- **2026-10-01** · `/pr-self-review`: `INV-MIGRATION` fires on `server/src/db/migrations/meta/_journal.json` for
  EVERY new generated migration (it is status `M`, not `A`), and `INV-RUNTIME-DATA` on any `client/src/vendor/ui/**`
  edit. Both are file-level findings (`start_line: 0`), so `// pr-self-review-ignore` can never match them — the only
  exit is `report.mjs --override "<reason>"`. Also: run `cache.mjs store` after EVERY fan-out pass, or the next
  `cache.mjs plan` re-reviews everything since the last store; and tell reviewers `start_line` is a SOURCE-file line —
  they otherwise cite `diff.patch` line numbers and grounding drops the finding. · ref: `.claude/skills/pr-self-review/scripts/invariants.mjs`, `report.mjs` (`applySuppression`)

- **2026-10-02** · `/pr-self-review`: run `cache.mjs store` only AFTER `agent-findings.json` holds this pass's
  findings and BEFORE editing the reviewed files. `store` hashes the files in the current `plan.json` and marks them
  reviewed with whatever the findings file contains — run it after a fix commit and the NEW, unreviewed version is
  cached as clean (it happened once; recovery: `cache.mjs clear` and a full re-plan). · ref: `.claude/skills/pr-self-review/scripts/cache.mjs`
- **2026-12-08** · `/pr-self-review` on an UNCOMMITTED feature goes stale the moment you commit it. The gate's
  `diff_hash` takes `git rev-parse HEAD` as an input, so a commit makes it stale even when the diff content is
  identical. Commit and push first, then run `/pr-self-review`, then open the PR. · ref:
  `.claude/skills/pr-self-review/scripts/gate.mjs` (`diffHash(buildDiff(...), HEAD)`)

- **2026-10-07** · Claude Code auto mode denies an agent's `Write` of a new hook script under `.claude/hooks/`
  as `[Self-Modification]`, and the denial covers every route to the same file. `.claude/agents/*.md` and
  edits to `.gitignore` / `AGENTS.md` pass. So when a plan includes a hook script, hand that file to the
  user to create or approve, and do NOT wire a frontmatter `hooks:` entry to a script that does not exist yet.
  · ref: `.claude/agents/implementer.md` (shipped without its planned guard hook)

- **2026-10-07** · Subagent frontmatter (Claude Code 2.1.x, code.claude.com/docs/en/sub-agents):
  - `isolation: worktree` branches from the DEFAULT branch, not the caller's HEAD, so it is useless for work on a
    feature branch.
  - `skills:` preloads full skill text, but cannot preload a `disable-model-invocation: true` skill
    (`pr-self-review`).
  - Non-fork subagents get CLAUDE.md/AGENTS.md but NOT the conversation, so hand them work by file path.
  · ref: `.claude/agents/planner.md`, `.claude/agents/implementer.md`

- **2026-10-07** · An agent definition is cached when the session first loads it. A `hooks:` block added to
  `.claude/agents/<name>.md` later in the same session is silently ignored: the guard did not fire and the
  denied command ran. Smoke-test frontmatter changes in a FRESH process, e.g.
  `claude -p --model haiku --allowedTools "Agent" "Bash(git switch:*)" -- "<delegate to the agent>"`, where the
  same hook did deny. Unit tests of the script alone do not prove the wiring.
  · ref: `.claude/hooks/implementer-guard.mjs`, `.claude/hooks/implementer-guard.test.mjs`

- **2026-10-07** · A `.md` file without frontmatter in `.claude/agents/` is skipped. It does not become an
  agent and produces no error, so `.claude/agents/README.md` is safe. Verified in Claude Code 2.1.284 by asking a
  fresh `claude -p` session to list its `subagent_type` names. `claude agents` cannot do this: it manages
  background sessions and does not list definitions. · ref: `.claude/agents/README.md`
- **2026-10-07** · No CI workflow runs `.claude/hooks/*.test.mjs`. `skills.yml:43` runs only `gate.test.mjs`, but
  `implementer-guard.mjs` imports `statements()` from `gate.mjs`. A `gate.mjs` change can therefore break the guard
  while CI stays green. After touching `gate.mjs`, also run `node --test .claude/hooks/implementer-guard.test.mjs`.
  · ref: `.github/workflows/skills.yml:43`, `.claude/hooks/implementer-guard.mjs:14`
- **2026-10-07** · The Edit tool trims trailing whitespace from `old_string` / `new_string`. Replacing
  `const GIT = ` with `export const GIT = ` produced `export const GIT =String.raw…`: the separating space was
  lost. Always end both strings on a non-space token. Tests can miss this kind of damage. · ref: `.claude/hooks/implementer-guard.mjs`
- **2026-10-07** · Smoke-testing an agent guard via `claude -p`: two traps. (1) A read-only agent refuses a
  `touch` request from its prompt and never calls Bash, so the hook goes unexercised. Use a harmless command
  that is NOT on the allowlist, such as `node --version`. (2) Pre-approve only `--allowedTools "Agent"`. With
  `Bash(node:*)` pre-approved, the haiku main session ran the command itself and printed `v24…`, which looks
  like the guard failed. `--disallowedTools Bash` also strips Bash from the subagent. Expect
  `agent-guard[<profile>]` in the output. · ref: `.claude/hooks/agent-guard.mjs`
- **2026-10-07** · Diff a branch against `origin/main`, not local `main`, when scoping a review
  (architecture-reviewer, plan-verifier, self-review) — or `git fetch` first. Local `main` lags after PRs
  are merged on GitHub (here `53a096c` vs `origin/main` `6dcae1c`), so `git merge-base HEAD main` pulls
  ~150 already-merged files from earlier lessons into the review scope. · ref: `git merge-base HEAD origin/main`
- **2026-10-07** · When checking UI with the Playwright MCP, delete `.playwright-mcp/` afterwards — it writes
  snapshots, console logs and screenshots there in the repo root, only that folder and the repo are allowed
  save roots (the session scratchpad is refused), and it is not in `.gitignore`. Also, `fullPage: true`
  does not capture below the fold on the studio pages (content scrolls inside an inner container): scroll
  the target with `browser_evaluate` + `scrollIntoView`, then take a viewport screenshot. · ref: `.gitignore`
- **2026-10-08** · Don't assume `.devdigest/` is git-ignored — only `.devdigest/cache/`, `pr-self-review/` and
  `plans/` are. A tool state file written to `.devdigest/<file>` shows up as untracked; the first
  `stop-check.mjs` rewrite stored its tree-hash there and the hash changed on every run, so the hook re-asked
  forever. Keep tool state in `os.tmpdir()` or under an ignored subfolder. · ref: `.gitignore:19-31`,
  `.claude/skills/engineering-insights/scripts/stop-check.mjs`
- **2026-10-09** · After editing an agent's frontmatter, parse it as YAML — never put `: ` inside an
  unquoted `description` (e.g. "`phase: P2`"). The YAML breaks, and Claude Code silently drops the agent
  from the available list (no error), while `agent-guard.test.mjs` / `implementer-guard.test.mjs` stay
  green because they never parse the frontmatter. Check: `python -c "import yaml,re,sys;
  s=open(sys.argv[1],encoding='utf8').read().replace('\r\n','\n');
  yaml.safe_load(re.match(r'---\n(.*?)\n---\n',s,re.S).group(1))" .claude/agents/<name>.md`.
  · ref: `.claude/agents/implementer.md:3`
- **2026-10-09** · `/pr-self-review`: `INV-SHARED-DRIFT` is also a file-level finding (`start_line: 0`), so the
  inline `// pr-self-review-ignore: INV-SHARED-DRIFT — …` that `references/invariants.md` recommends never matches
  it — a server-only port change (e.g. `vendor/shared/adapters.ts`) can only pass via `report.mjs --override`.
  `INV-SECRET` IS line-level: a trailing ignore on each fixture line works. · ref:
  `.claude/skills/pr-self-review/references/invariants.md` ("Known limits")
- **2026-10-19** · Claude Code defers MCP tools by default (tool search). At session start it loads only the tool
  NAMES and the server's `instructions` string, which is cut at 4,096 chars. Claude decides when to search for the
  tools based on `instructions`, so keep it short (≈300–600 chars) and keyword-rich.
  - Descriptions of tools that load up front are cut at 4,096 chars, deferred ones at 16,384.
  - Tool output warns at 10k tokens and is capped at 25k (`MAX_MCP_OUTPUT_TOKENS`).
  - `ENABLE_TOOL_SEARCH=false`, `_meta["anthropic/alwaysLoad"]` or a non-first-party `ANTHROPIC_BASE_URL` all turn
    deferral off.
  - Cursor and VS Code still send every schema in each request.
  - Measure the cost with `/context`. · ref: https://code.claude.com/docs/en/mcp
- **2026-10-23** · Node 24: `node --test .claude/skills/pr-self-review/scripts/` (a directory) does not discover the
  tests. It runs the directory as one file and reports `✖ … scripts 'test failed'`, with 0 tests. Pass the files
  instead: `node --test .claude/skills/pr-self-review/scripts/*.test.mjs` (32 tests); CI runs `gate.test.mjs`
  directly. · ref: `.github/workflows/skills.yml:44`
- **2026-10-23** · `plan-verifier` on a large plan (~260 traceable rows, 4 phases, 69 files) hits its 50-turn limit
  before writing any report: the notification says "stopped at its 50-turn limit". Resume it with SendMessage and
  ask for the report from the evidence it already has, unfinished rows marked NOT VERIFIABLE. That costs one turn,
  not a rerun. For plans this size, pass `diff-index:` and per-phase reports, and expect the resume.
  · ref: `.claude/agents/plan-verifier.md`
- **2026-10-23** · `claude -p` with `--allowedTools` / `--disallowedTools` / `--mcp-config`: these flags are variadic
  (`<tools...>`). A prompt given as the last argument is swallowed as tool names ("Permission deny rule … matches no
  known tool"), and then `-p` fails with "Input must be provided". Pipe the prompt instead: `echo "…" | claude -p …`.
  For an isolated headless test that skips the project's hooks, add `--setting-sources user`. · ref: `claude --help` (2.1.309)
- **2026-10-23** · Supersedes 2026-10-23 (Open Questions, `.mcp.json` cwd). Moot for this repo: the MCP server is opt-in
  via `claude --mcp-config mcp/devdigest.mcp.json`, started from the root, and there is no root `.mcp.json`. See `mcp/INSIGHTS.md`.
- **2026-10-24** · To get a lesson's design source from the Claude Design prototype link, do not trust the `Artifact read`
  summary (it only sees "Unpacking…"); open the raw HTML it saves, parse `<script type="__bundler/manifest">` (JSON
  `{id: {mime, compressed, data}}`), base64-decode each `data` and gunzip when `compressed`, then grep the chunks for the
  feature name — each screen is a plain JSX file (e.g. `/* blast.jsx … */`) and the mock data lives in a separate chunk
  — why: the prototype is a gzip+base64 bundle, so text search on the HTML finds nothing · ref: `.devdigest/plans/research/08-blast-prototype.jsx`
- **2026-10-24** · To split two features that ended up in one uncommitted tree (L04 + L05), recover the older version of a
  file a subagent edited from its transcript, not from `tasks/<id>.output` (an empty link): the JSONL is at
  `~/.claude/projects/<project>/<session>/subagents/agent-<id>.jsonl`, and every `tool_use` appears TWICE (dedupe by
  `id`). Edits done by `node`/`sed` scripts in Bash are there verbatim, and the agent's earlier `cat`/`sed -n`
  outputs (`tool_result`) hold the text a regex replace threw away. Prove the reconstruction by re-applying the forward
  edits and byte-comparing with the tree, stage it with `git hash-object -w --path=<p>` + `git update-index --cacheinfo`,
  then test the commit alone with `git stash push -u` (ignored `node_modules` stay) and `trap 'git stash pop' EXIT`
  — why: untracked files have no git baseline · ref: branches `feat/l04-mcp-server` / `feat/l05-blast-radius`
- **2026-10-24** · `gh` is not installed on this Windows machine (neither Git Bash nor PowerShell), so `/pr-self-review`
  step 7 cannot run `gh pr create`: open the PR with the GitHub MCP connector (`create_pull_request`) and paste
  `pr-body-section.md` (with its `<!-- pr-self-review:<hash> -->` marker) into the body yourself — the PreToolUse gate
  only matches `gh pr …` commands, so nothing checks that path. The gate's freshness hash includes HEAD's SHA, so any
  rebase makes the report stale; re-run `/pr-self-review` (skill reviews mostly come from the cache, but files git
  re-checked-out with CRLF miss it) · ref: `.claude/skills/pr-self-review/scripts/gate.mjs:151-155`, PR #12
- **2026-11-01** · Figma MCP `get_screenshot` returns a short-lived URL plus curl instructions by default, not the
  image. An agent without Bash / WebFetch (e.g. `spec-creator`) must pass `enableBase64Response: true` to see the
  frame at all; cap `maxDimension` to keep the context small. Never give a spec or planning agent
  `get_design_context` — it returns generated code. Every Figma file tool also needs `create_session` first and its
  `sessionId` · ref: `.claude/agents/spec-creator.md` → "Step 2"
- **2026-11-01** · A NEW `.claude/agents/<name>.md` created mid-session shows up in the same session's agent list
  (with its `tools:`) a turn later — you can try a brand-new agent without a restart. The 2026-10-07 caching trap
  still applies to EDITS of an agent the session has already loaded · ref: `.claude/agents/spec-creator.md`
- **2026-11-01** · To see where the agent pipeline spends tokens, read `<session>/subagents/agent-<id>.meta.json`
  (`agentType`, `description`) next to each transcript and sum `message.usage` once per assistant `message.id`.
  Measured over L03–L05: test output is only ~5% of implementer tool-result bytes (the agents already pipe through
  `| tail`). The cost is the context re-sent on every turn, 70–100K tokens per turn: the whole plan (37–46 KB) plus
  the preloaded skills (24 KB). In the L05 cycle, the `/pr-self-review` Explore fan-out took 30%, the planner 26%,
  the 7 implementer runs 19% and `plan-verifier` 17%. The single unphased L03 implementer run took 92 turns and
  17.2M cache-read tokens. Measure this before you "optimise the tests" · ref: `~/.claude/projects/<project>/<session>/subagents/`
- **2026-11-01** · Every subagent already gets the root `AGENTS.md` in its context: the transcript shows "Contents of
  …\AGENTS.md (project instructions)" through the root `CLAUDE.md` import. So an agent prompt that says "Read root
  `AGENTS.md`" pays 10.5 KB twice on every turn. A nested `<pkg>/CLAUDE.md` arrives only as the literal text
  `@AGENTS.md`, because the import is NOT expanded, so package `AGENTS.md` files still have to be Read. This is
  the mechanism behind "subdirectory auto-load is unreliable" · ref: `.claude/agents/implementer.md` → "Before the first edit"
- **2026-11-01** · Finish every edit — docs and READMEs included — BEFORE `node scripts/verify.mjs`, and touch
  nothing while it runs (~70 s here). It fingerprints the tree at the start and the end: a README edited mid-run left
  all 10 lanes green but printed "WARNING the tree changed during the run — the record is already stale", so the
  record is unusable for `plan-verifier` / the PR and the whole run must be repeated · ref: `scripts/verify.mjs`
- **2026-11-08** · The Edit/Write tools can turn a `\u2028` / `\u2029` escape written inside a regex literal into
  the literal character — a JS line terminator, so the file no longer parses. Match separators by char code
  (`c === 0x2028`) instead of regex escapes · ref: `server/src/modules/brief/helpers.ts:282-283` (`inertPath`)
- **2026-11-08** · For a branch stacked on an unmerged one (here `feat/l05-pr-brief` on `feat/l05-project-context`,
  open PR #14), run `/pr-self-review` with `collect.mjs --base feat/l05-project-context` — the bare branch name;
  preflight fetches it and prefixes `origin/` itself. The default `base: main` would review the parent PR's files
  too. Also: `invariants.mjs` still lists an inline-suppressed `INV-SECRET`; the suppression is applied by
  `checks.mjs` (`blockers: []`) and the report · ref: `.claude/skills/pr-self-review/scripts/preflight.mjs:51-71`
- **2026-11-08** · On a PR page, do not wait for the PR Brief with Playwright `browser_wait_for` text ("Review focus",
  "Regenerate", "Risk areas"): the rendered PR description often repeats those labels, so the wait returns while
  the brief is still generating. Poll the card itself in `browser_evaluate` until
  `[role=region][aria-label="PR Brief"]` has no `[role=status]`. The deep-link line flash starts only after the
  diff loads (~2.5 s on a 75-file PR) and lasts 2 s; detect it by polling for the `inset 0 0 0 2px` ring, not
  from a screenshot taken right after the click · ref: `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBrief/PrBriefCard.tsx`
- **2026-11-22** · Claude Agent SDK (0.3.198): `allowedTools` only AUTO-APPROVES tools, it does not restrict them.
  Under `permissionMode: "bypassPermissions"` an eval with `allowedTools: ["Read","Grep","Glob"]` still ran `Write`
  and created `dependency-sprint-plan.html` in the repo root. Restrict with `disallowedTools` (removed from the model's
  context) or `tools` (`[]` = no built-in tools) — evals now do both in `toolOptions()`; never rely on
  `allowedTools` for safety in any SDK script · ref: `evals/src/runtime/run-claude.ts` (`toolOptions`),
  `evals/src/runtime/tool-options.test.ts`
- **2026-11-22** · An eval trace's `N turns` is NOT the SDK turn count: `runClaude` increments `numTurns` per
  assistant message, and one SDK turn can emit several. `28 turns` with `maxTurns: 16` is normal, not a broken
  limit — judge truncation by the case's `isError`/`ERROR (max turns)` marker instead · ref:
  `evals/src/runtime/run-claude.ts` (`numTurns++` on `msg.type === "assistant"`)
- **2026-11-22** · `pnpm eval:repeat … -n 5` is silently capped to 2 runs (`MAX_TIMES = 2`, printed once as
  "capping -n 5 → 2 (token economy)"), although `evals/README.md` examples use `-n 5`; `eval:benchmark -n` is NOT
  capped. A before/after (`eval:delta`) on agents therefore rests on n=2 unless `MAX_TIMES` is raised on purpose. Also:
  `agentTask` / `skillTask` read the artifact file from disk on every run, so do not edit the agent/skill while a
  series is running — it mixes both versions into one label · ref: `evals/src/repeat.ts:75`,
  `evals/src/artifacts/load.ts` (`agentContent`)
- **2026-11-22** · Supersedes 2026-11-22 (`MAX_TIMES`): the cap is now ONE constant, `MAX_RUNS = 2` in
  `evals/src/config.ts`, and it is both the default and the upper bound of `eval:repeat` AND `eval:benchmark` (per
  config, so a benchmark is at most 4 sessions per case); README examples no longer pass `-n 5`. For a deliberate n≥5
  stability or lift run raise `MAX_RUNS` there, not a local constant · ref: `evals/src/config.ts` (`MAX_RUNS`),
  `evals/src/repeat.ts`, `evals/src/records/benchmark.ts`
- **2026-11-23** · Treat a `claude-md-routing` failure on the default `EVAL_MODEL` (Haiku) as indicative, not as a broken
  `AGENTS.md`: on the same cases Haiku went 1/2 on server / cross-package / PR — it answered from a Docs-table row
  without opening the doc (invented `service.ts` / `fileRank` instead of `rank.ts` / `file_rank`), skipped
  `mcp/AGENTS.md`, and called `Skill(pr-self-review)` — while `EVAL_MODEL=claude-sonnet-5-5` passed every rule (its one
  miss was `maxTurns`). Confirm on Sonnet before editing instructions; Sonnet costs ~2.5× output tokens and ~2× time
  per case (n=2) · ref: `evals/results/repeat-routing-v3.json`, `evals/results/repeat-sonnet-v1.json`
- **2026-11-23** · `/pr-self-review` counts untracked files, so an un-ignored eval workspace floods it: 447 generated
  files under `.devdigest/skill-evals/` turned a ~20-file change into 652 files and added drizzle/zod reviewer routes over
  model outputs (now git-ignored). Before the fan-out, check `plan.json` routes for generated dirs and ignore them. Also:
  `routing.md` has no glob for `evals/src/**` or `evals/workflow/**` — eval harness code gets no skill reviewer (only
  `security` via filename patterns), so review it by hand or add a route · ref: `.gitignore`,
  `.claude/skills/pr-self-review/references/routing.md`
- **2026-11-23** · CI eval selection (`evals/scripts/ci-detect.mjs`): watch `AGENTS.md`, not only `CLAUDE.md` — every
  `CLAUDE.md` here is a one-line `@AGENTS.md` stub, so a detector keyed on `CLAUDE.md` never sees an instruction change
  (the first version did exactly that). And pass vitest DIRECTORY filters with a trailing `/` (`agents/architecture-reviewer/`):
  filters are substrings, so the bare path also ran `agents/architecture-reviewer-lite/` — double cost per PR
  · ref: `evals/scripts/ci-detect.mjs` (`HARNESS_WIDE`, `toMatrix`), `evals/scripts/ci-detect.test.mjs`
- **2026-11-23** · **Symptom:** `pnpm proxy:up` waits 2 min, then "proxy did not become healthy"; container log: "LiteLLM
  proxy refused to start: no master key is set". **Cause:** `ghcr.io/berriai/litellm:main-stable` (floating tag) now
  refuses the old no-auth mode. **Fix (done):** `LITELLM_MASTER_KEY: ${OPENROUTER_API_KEY}` in
  `evals/proxy/docker-compose.yml` — both eval clients already send that key as bearer, so no new secret; do not use the
  `dangerously_permit_weak_or_unset_master_key` escape. The tag floats, so the next breaking LiteLLM change lands the same
  way — read `docker compose -f evals/proxy/docker-compose.yml logs` first · ref: `evals/proxy/docker-compose.yml`
- **2026-11-23** · The pr-self-review gate is a `PreToolUse` hook on the Bash command `gh pr create` / `gh pr merge` only.
  On a machine without `gh` (this Windows box: not in Git Bash or PowerShell PATH) a PR opened through the GitHub MCP
  connector (`create_pull_request`) is never gated — so before using it, check by hand that `report.json` is fresh and
  PASS and paste `.devdigest/pr-self-review/pr-body-section.md` (with its `<!-- pr-self-review:<hash> -->` marker) into the
  body, as done for PR #17 · ref: `.claude/settings.json` (PreToolUse), `.claude/skills/pr-self-review/SKILL.md` §7
- **2026-11-24** · `tools: Bash` in a workflow-eval trace does NOT mean Bash ran: `runClaude()` logs every `tool_use`
  block, including calls to tools removed via `disallowedTools` (`MUTATING_TOOLS`), which the SDK rejects. Non-Claude
  models (`deepseek/deepseek-v4.1-flash`) keep emitting such calls (git/gh checks) and each rejection burns a turn —
  budget `maxTurns` ~1.5× the Sonnet value for them instead of reading it as a sandbox leak · ref:
  `evals/src/runtime/run-claude.ts:119`, `evals/src/config.ts:39`

## Recurring Errors & Fixes

- **2026-11-01** · **Symptom:** `/pr-self-review` reports `INV-SHARED-DRIFT … adapters.ts:0` and the
  `// pr-self-review-ignore: INV-SHARED-DRIFT — …` that `references/invariants.md` recommends does nothing.
  **Cause:** the finding is file-level (`start_line: 0`); `applySuppression` only checks lines `n` and `n-1`, so like
  `INV-MIGRATION` / `INV-RUNTIME-DATA` it can never be suppressed inline. **Fix:** mirror the change into the other
  `shared` copy (the rule compares paths only), or `report.mjs --override "<reason>"` · ref:
  `.claude/skills/pr-self-review/scripts/report.mjs` (`applySuppression`)
- **2026-11-01** · **Symptom:** the planner stops with "stopped at its 60-turn limit" and needs `SendMessage`
  resumes — in two feature runs in a row (L05 `6b708d4b`: 62 turns; Project Context `becb6c70`: 83 turns, 2 resumes,
  `plan.mjs lint` ×10). **Cause:** wide research plus many small trimming passes to fit the plan-size cap.
  **Fix (proposed, not applied):** a turn budget with "write the plan file by ~turn 40", size against 20 KB before
  the first lint, and spec-creator's "Found so far" lines in the planner brief · ref: `.claude/agents/implementation-planner.md`,
  `.devdigest/retros/2026-11-01-becb6c70.md`

- **2026-09-23** · **Symptom:** `GET /repos` → 500; logs show `read ECONNRESET`, then `28P01 auth_failed`
  with garbled (cp1251) text, while the Docker container is healthy and logs no connections.
  **Cause:** a local Windows PostgreSQL service (`postgresql-x64-17`) also listens on :5432 and wins the
  port, so the API talks to the wrong server. **Fix:** `Stop-Service postgresql-x64-17` (admin) and
  restart the container — or map the Docker DB to another port and update `DATABASE_URL`.
  · ref: `server/.env` → `DATABASE_URL`
- **2026-10-09** · **Symptom:** the UI shows `Files changed � 3 files` / `Review not run yet � …`; typecheck,
  lint and RTL tests (regex matchers) all pass. **Cause:** a subagent edit on Windows wrote cp1252 single bytes
  (`0xB7` for `·`, `0x97` for `—`) into UTF-8 files (`client/messages/en/prReview.json`,
  `client/src/lib/hooks/reviews.ts`); they decode to U+FFFD. **Fix:** before review, decode every changed and
  untracked file with `new TextDecoder('utf-8', { fatal: true })` (or `file <path>` → "Non-ISO extended-ASCII")
  and map the bytes back; assert user-visible strings containing `·`/`—` exactly, not by regex
  · ref: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx`
- **2026-11-01** · **Symptom:** an `implementer` phase spends 3–4 turns rebuilding a test file it had just written
  (L05 P1: `server/test/contracts.test.ts` truncated). **Cause:** the agent still writes files from Bash
  (`printf … >>` into CRLF files, `cat > f <<'EOF'`, `sed -i`, `python - <<`; seen in L04 P3 and L05 P1). The
  AGENTS.md gotcha is advice only, and these writes also bypass `implementer-guard.mjs`, whose path rules check only
  the `file_path` of Edit/Write. **Fix:** deny file-writing Bash statements in the guard (redirects to repo paths,
  `tee`, `sed -i`, interpreter heredocs) so edits go through Edit/Write · ref: `.claude/hooks/implementer-guard.mjs:23-42`
- **2026-11-21** · **Symptom:** `cd evals && pnpm eval:quality` dies with an uncaught `YAMLException: incomplete
  explicit mapping pair … line 3, column 650` after printing a few skills; no per-skill `FAIL` verdict.
  **Cause:** second hit of the 2026-10-09 trap, now in a SKILL.md — `frontend-ui-architecture`'s unquoted
  `description` contained `Architecture only: for …`; `gray-matter` (js-yaml 3) throws and `evaluate()` has no
  try/catch, so one bad skill aborts the whole run. **Fix:** no `: ` inside an unquoted `description` (use `—` or
  quote the value); `skill-quality.ts` should wrap `matter(...)` and report FAIL (not done yet)
  · ref: `.claude/skills/frontend-ui-architecture/SKILL.md:3`, `evals/src/skill-quality.ts:38`
- **2026-11-21** · **Symptom:** on Windows `cd evals && pnpm eval:benchmark skills/<name> -n 3` prints
  `? test case(s) × 3 runs × 2 configs = 0 sessions`, then crashes with `Error: spawn pnpm ENOENT`.
  **Cause:** `pnpm` is `pnpm.cmd`; `execFileSync`/`spawn` without a shell cannot start it (and since Node 20.12
  `.cmd` needs a shell anyway), and `countTests` swallows the error and returns `null`. **Fix:** `shell: true`
  on `win32` in both calls (done; Node prints a harmless DEP0190 warning). Plain `pnpm vitest run skills/<name>`
  was never affected. · ref: `evals/src/run-vitest.ts:15-18`
- **2026-11-22** · Supersedes 2026-11-21 (`shell: true` for `pnpm.cmd`): **Symptom:** `pnpm eval:repeat … -t "a|b"`
  prints `run 1/2 no records — run crashed` plus a mojibake cmd.exe "\"b\" is not recognized" line; no session starts.
  **Cause:** with `shell: true` cmd.exe re-parses the args, so `|` (also `&`, `<`, `>`, `^`) in a `-t` pattern became a
  pipe. **Fix (done):** `run-vitest.ts` spawns `process.execPath node_modules/vitest/vitest.mjs` — no pnpm, no shell, no
  quoting, no DEP0190. Note: `vitest list` ignores `-t`, so the "N test case(s)" header counts the whole file
  · ref: `evals/src/run-vitest.ts` (`VITEST_BIN`)
- **2026-11-22** · `-t` in `eval:repeat` / `vitest run` is matched against the FULL test name, which starts with the
  describe label (`workflow:claude-md-routing > …`) — so `-t "rout|…"` selected every case of that file and a 12-session
  run became 16. Pick a `-t` token that is absent from the describe label (check the label in `describeWorkflow(...)`),
  e.g. a word only in the case `name`; `vitest list` cannot confirm it because it ignores `-t`
  · ref: `evals/src/dsl/describe.ts`, `evals/workflow/claude-md-routing.eval.ts`
- **2026-11-22** · **Symptom:** a workflow eval (`kind: "activation"` / `"dispatch"` / `"trace"`) shows ✓ in vitest but
  `"outcome": false` in `evals/results/records.jsonl`, so `eval:repeat` / `eval:delta` count it as a failure.
  **Cause:** `record()` derives `outcome` from `!result.isError` when there is no judge verdict, and a session that
  hits `maxTurns` is `isError` even after the asserted behavior (skill engaged) already happened. **Fix:** pass the
  assertion's own result into `record()` for workflow cases (not done yet); until then read workflow pass/fail from
  vitest, not the records · ref: `evals/src/records/record.ts` (`outcome`), `evals/src/dsl/case.ts` (activation branch)
- **2026-11-22** · Supersedes 2026-11-22 (workflow `outcome`): fixed — every workflow branch now passes `passed` (its
  own assertion) to `record()`, decided by `decideOutcome()`; records written before this fix still carry the old
  value for workflow cases, so do not mix them into `eval:delta` · ref: `evals/src/records/record.ts` (`decideOutcome`),
  `evals/src/records/outcome.test.ts`
- **2026-11-22** · **Symptom:** a benchmark's per-practice matrix shows the same practice twice with slightly different
  wording, one row `n=1`, flagged `missing_data`. **Cause:** `llmJudge` stored the practice text the judge ECHOED (it
  rewords: dropped ")", "the finding" → "it"), stats key by that text, and `score` divided by the judge's result count.
  **Fix (done):** `alignResults()` re-keys results to the case's own practices (text, then position; missing = FAIL) and
  the denominator is the case's practice count · ref: `evals/src/scoring/llm-judge.ts`, `evals/src/scoring/align.test.ts`
- **2026-11-22** · **Symptom:** `pnpm eval:workflow` fails 3 `trace` cases of `review-workflow` on any model ("filesRead"
  lacks the expected doc). **Cause:** `evals/workflow/review-workflow.cases.ts` came with the eval package from another
  repo (commit 221623e) and asserts reads of `server/docs/api-contracts.md`, `reviewer-core/docs/pipeline.md`,
  `reviewer-core/insights/gotchas.md` and a CLAUDE.md "Read When" table — none exist here (`server/docs/`,
  `reviewer-core/docs/` hold only `.gitkeep`; root `AGENTS.md` has a "Docs" table). **Fix:** rewrite those cases against
  files the routing really points to (`<package>/AGENTS.md`, `<package>/INSIGHTS.md`, `TESTING.md`, `specs/README.md`)
  before reading their failures as harness regressions · ref: `evals/workflow/review-workflow.cases.ts`
- **2026-11-22** · Supersedes 2026-11-22 (review-workflow fixture drift): those cases are replaced by
  `evals/workflow/claude-md-routing.cases.ts`. **Symptom:** on Windows a workflow case "did not read" a file the model
  did read, and `activated()` missed a skill engaged by reading its SKILL.md. **Cause:** the trace keeps the path as the
  model wrote it — `records.jsonl` holds `D:\…\server\AGENTS.md`, `./server/AGENTS.md`, `/server/AGENTS.md` side by
  side — and the asserts did a raw `includes("server/AGENTS.md")`. **Fix:** compare only through `wasRead()` /
  `skillEngaged()` in `evals/src/dsl/trace-check.ts` (backslashes normalised); never `filesRead.includes` directly
  · ref: `evals/src/dsl/trace-check.ts`, `evals/src/dsl/trace-check.test.ts`
- **2026-11-24** · **Symptom:** on CI (`deepseek/deepseek-v4.1-flash`) workflow cases failed with
  `Claude Code returned an error result: Reached maximum number of turns (N)` and printed no trace at all, while the
  same cases on Sonnet failed (if ever) with a readable miss list. **Cause:** `runClaude()` rethrew the SDK max-turns
  error whenever no TEXT block had been collected; Sonnet writes a sentence before each tool call, DeepSeek calls
  tools silently, so its whole Skill/Read trace was discarded. **Fix:** rethrow only when the session did nothing
  (no text AND `toolCallCount === 0`); a positive `activation` case now early-stops via `stopWhen` once
  `skillEngaged()` holds. Also: SDK `maxTurns` counts round trips, not assistant messages — DeepSeek's parallel tool
  calls log 29 "turns" inside `maxTurns: 12` · ref: `evals/src/runtime/run-claude.ts:160`, `evals/src/dsl/case.ts:148`
- **2026-12-08** · **Symptom:** a feature PR that never touched `AGENTS.md` turned `evals (workflow)` red: the
  cross-package `claude-md-routing` case failed every `expectText` regex with "session ended with an error (maxTurns
  hit?)", while the trace showed every expected read (both `shared` copies, `mcp/AGENTS.md`, `mcp/src/contracts.ts`).
  **Cause:** on `deepseek/deepseek-v4.1-flash` the turn budget scales with the repo surface — L06 added files under
  `shared/contracts/`, the model walked them too (53 tool calls) and ran out before writing its answer.
  **Fix:** when the reads are right and only the text is empty, raise that case's `maxTurns` (16 → 24 here) with a
  dated comment; do not edit `AGENTS.md`. Third hit after 12 → 16 on 2026-11-24 · ref:
  `evals/workflow/claude-md-routing.cases.ts:84`
- **2026-12-08** · **Symptom:** `evals (skills)` failed with `Test timed out in 240000ms` although the log right above
  shows the judge scoring that very case 8/8. **Cause:** a skill quality case with `tools: ["Read","Grep","Glob"]` can
  still spawn subagents — `allowedTools` only auto-approves and `toolOptions()` removes only `MUTATING_TOOLS`, so
  `Agent` stays usable; DeepSeek dispatched two (`general-purpose`, `claude`) and the session took 320 s, past the
  global `testTimeout`. **Fix:** give the slow case `timeoutMs` (new `QualityCase` field, passed to vitest `test()`);
  if subagents in skill cases are unwanted, add `Agent`/`Task` to `disallowedTools` for quality runs — not done yet ·
  ref: `evals/src/dsl/case.ts`, `evals/src/runtime/run-claude.ts:55`, `evals/skills/dependency-checker/dependency-checker.cases.ts:85`

## Session Notes

### 2026-09-29 — built the `frontend-ui-architecture` skill
Project-owned skill covering placement/splitting/naming/import direction only; performance is
explicitly delegated to the vendored `next-best-practices` and `react-best-practices`. Note the
deliberate conflict recorded in its SKILL.md: `react-best-practices` says "Shared utilities go in
`utils/`" and this skill forbids that folder name — placement and naming defer to the new skill,
everything else to the vendored one.

### 2026-09-29 — research notes: React business-logic architecture
Web research only, no code touched; output in `research_notes/Архитектура React и Next js/`.
Fetchable primary sources: react.dev, redux.js.org/style-guide, tanstack.com query docs, tkdodo.eu,
martinfowler.com, kentcdodds.com, alexkondov.com, bespoyasov.me. Blocked: medium.com (403) and every
archive/mirror route to it — see the Tool & Library Notes entry above before planning a quote-exact task.

### 2026-09-29 — CLAUDE.md → AGENTS.md across all packages
Renamed the five memory files and added `@AGENTS.md` stubs, in two commits so `git log --follow`
still traces the history. Cross-references updated in the root memory, `client/AGENTS.md`,
`.claude/skills/engineering-insights/SKILL.md` and `e2e/INSIGHTS.md`; the untracked, dangling
`.claude/CLAUDE.md` (`@Agents.md` → no such file) was deleted. `.claude/skills/zod/AGENTS.md` is an
unrelated vendored skill asset and was left alone.

### 2026-10-07 — `planner` + `implementer` subagents
Added `.claude/agents/planner.md` (read-only, opus, preloads both architecture skills) and `implementer.md`
(sonnet, edits plus package tests, no review). Both map files to skills through `pr-self-review/references/routing.md`.
Plans travel as `.devdigest/plans/*.md` (git-ignored). The PreToolUse guard hook is still missing (see Tool & Library Notes).
Later the same day the user approved the guard. Added `.claude/hooks/implementer-guard.mjs` with `node --test` coverage,
reusing `statements()` (now exported) from `pr-self-review/scripts/gate.mjs`. It is verified to deny in a fresh session.

### 2026-10-07 — `test-writer`, `plan-verifier`, `architecture-reviewer`, `doc-writer`
Added the four agents plus `.claude/hooks/agent-guard.mjs <profile>`. All profiles share one Bash allowlist and
differ only in the paths Edit/Write may touch. A wiring test pins the agent → profile map. Each profile is
verified to deny in a fresh `claude -p --model haiku --allowedTools "Agent" …` session.

### 2026-10-19 — research: `devdigest-mcp` server (L04)
Web + codebase research only, no code. There is no MCP code yet. 3 of the 5 tools map onto existing routes
(`GET /agents`, `POST /pulls/:id/review`, `GET /repos/:id/conventions`). `get_findings` needs a run-scoped route.
Blast radius has a service (`RepoIntelService.getBlastRadius`) but no route.

### 2026-10-31 — `planner` → `implementation-planner`
The planner no longer writes specs or plans spec steps (it used to, e.g. 08-blast-radius S10). It checks the
requirements, returns recommendations, and always asks multi-agent vs single-agent. The main session asks its
questions with `AskUserQuestion` and continues the same run through `SendMessage` (root `AGENTS.md` → Agents).

### 2026-11-01 — `spec-creator` agent + `spec-authoring` skill
Added `.claude/agents/spec-creator.md` (opus, no Bash, no guard hook — the user chose a prompt-only write limit) and
the project-owned skill `.claude/skills/spec-authoring/` (template, EARS, IDs, traceability, self-check), preloaded
by `spec-creator` and `implementation-planner`. Specs: root `specs/` for cross-package only, `<package>/specs/` else.

### 2026-11-01 — SDD pipeline audit (token usage measured from subagent transcripts)
Audited the agent pipeline (spec-creator → planner → implementer → reviewers → test-writer). The main costs are plan
size × turns, preloaded skills and the review fan-out, not test output. Nothing was changed in `.claude/`.

### 2026-11-01 — pipeline token fixes applied (same day, after the audit)
Changes, superseding "nothing was changed" above:
- `scripts/plan.mjs` (`slice` / `lint` / `files`) and `scripts/verify.mjs`, which runs every lane once and writes
  fingerprinted JSON. It reuses `planChecks()` from `pr-self-review/scripts/checks.mjs`.
- The planner writes its own plan file (`agent-guard planner`) and preloads 2 skills. The implementer preloads none
  and reads only its phase slice.
- `implementer-guard` denies Bash file writes.
- New order: verifier before test-writer, delta re-checks (`rows:`), plus a correctness review and a live check.
  Not changed: `/pr-self-review` still re-reviews onion / frontend-ui after `architecture-reviewer` (deliberate
  defence in depth; the user's call).

### 2026-11-01 — `/implement` command
User decisions: `spec-creator` and `implementation-planner` stay manual. `/implement`
(`.claude/skills/implement/`) runs everything after the plan, with review → ledger → fix-round loops
(delta re-review, cap 3, oscillation / no-progress stops). `test-writer` is off. Both reviewers moved to
`sonnet` and write their reports to files (`agent-guard reviewer`).
Renamed the same day at the user's request: `/implement` → `/run-plan` (`.claude/skills/run-plan/`).

## Open Questions

- **2026-09-29** · Is `server/package.json` still skip-worktree? Root `AGENTS.md` and the comments in
  `.github/workflows/server-unit.yml` both say it is (which is why CI inlines `pnpm exec vitest` / `eslint`
  instead of using scripts), but `git ls-files -v package.json` returns `H`, not `S`, in this working tree.
  If the flag is gone for everyone, the CI steps can call the package scripts directly and the AGENTS.md
  gotcha should be dropped. Check on a fresh clone before changing either. · ref: `.github/workflows/server-unit.yml`
- **2026-10-19** · MCP TypeScript SDK v2 (`@modelcontextprotocol/server`) examples import `zod/v4`. Server and
  reviewer-core pin `zod ^3.24.1`. Two things are unverified: whether the installed 3.x resolves to ≥3.25 (the
  first version that ships the `zod/v4` subpath), and whether v2 is tagged stable on npm. Check `npm view
  @modelcontextprotocol/server dist-tags` and the lockfile before choosing v1 or v2. · ref: `server/package.json`
- **2026-10-23** · `.mcp.json` stdio servers: the docs do not say which cwd Claude Code uses, and the desktop app was
  reported to use `$HOME` (#75266). `CLAUDE_PROJECT_DIR` is set in the server's env. In project `.mcp.json`,
  `args` must use `${CLAUDE_PROJECT_DIR:-.}`, but whether it expands there is unverified. Check with
  `claude mcp list` from the root AND from `server/` once `mcp/dist` exists. · ref: https://code.claude.com/docs/en/mcp
- **2026-11-01** · The 2026-10-09 PyYAML check fails on `implementation-planner.md` (`description: … Returns PLAN:
  READY, …` — an unquoted `: `), yet Claude Code listed `implementation-planner` as an available agent in the same
  session. So its frontmatter parser is more lenient than PyYAML here, and it is unclear which `: ` cases really drop
  an agent. Until checked in a fresh `claude -p` session, quote such descriptions anyway. · ref:
  `.claude/agents/implementation-planner.md:3`
- **2026-11-01** · Unverified: does a subagent whose `tools:` lists claude.ai connector MCP tools
  (`mcp__claude_ai_Figma__*`) get them, and must it load them through `ToolSearch` first? With another Figma MCP
  server the names differ and the allowlist silently gives none. Smoke-test `spec-creator` with a Figma URL in a
  fresh session. · ref: `.claude/agents/spec-creator.md:5`
- **2026-11-22** · Unmeasured: does moving computable rubric decisions from SKILL.md prose into the dependency-checker
  collector's output (per-package `→ propose:` commands, `[drift-linked]` / `[drift-isolated]`, `[unused-dev]`,
  `[dup-dev-tool]`) fix what haiku got wrong with prose alone (benchmark 2026-11-22: wrong manager 4/5, mcp demotion
  0/5, unused devDeps ranked P1 0/5)? Check with `cd evals && pnpm eval:benchmark skills/dependency-checker -n 5`
  · ref: `.claude/skills/dependency-checker/scripts/collect.mjs` (`renderCandidates`),
  `evals/results/benchmarks/2026-11-22T19-53-32-730Z/benchmark.md`
- **2026-11-22** · Unresolved: does dropping "quote the rule text" from `architecture-reviewer` hurt recall? Series
  `baseline` vs `version-B` (n=2, haiku-4.5) confirmed the edit changed behavior (quoted `Rule:` lines 9/10 → 0/18, ~20%
  fewer tokens, 29% fewer file reads) but is inconclusive on quality: no benign-diff false positives added, one
  `version-B` run missed `new PgCheckoutRepository()` (baseline 0 of 2 misses) — a misread of R6, not clearly the quote.
  Needs practices that measure rule-text quoting + recall, written in the agent's real vocabulary, and n≥5 (raise
  `MAX_TIMES`) · ref: `evals/results/repeat-baseline.json`, `evals/results/repeat-version-B.json`,
  `.claude/agents/architecture-reviewer.md:101,161`

_None yet._
