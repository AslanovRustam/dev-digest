# Eval Pipeline (L06)

> Type: explanation. As of `3465744` with uncommitted changes.
> Scope: [`specs/2026-12-05-eval-pipeline.md`](../../specs/2026-12-05-eval-pipeline.md).
> Contract: `server/src/vendor/shared/contracts/evals.ts` (identical copy in `client/src/vendor/shared/contracts/evals.ts`).

An agent owns a set of **eval cases**: a small diff, optional PR title and body, and a list of
expectations ("must find a finding here", "must not flag this"). The pipeline runs the agent's own
system prompt, model and linked skills over those cases, scores the findings that survive citation
grounding, and keeps one record per run so a prompt change can be compared with the run before it.

## Containers

```mermaid
flowchart LR
  subgraph Client
    card["FindingCard<br/>Turn into eval case"]
    tab["Agent editor<br/>Evals tab"]
    editor["Case editor<br/>/agents/:id/evals/:caseId"]
    dash["Eval Dashboard<br/>/eval"]
    agentPage["Agent eval page<br/>/eval/agents/:agentId"]
  end
  subgraph Server
    routes["evals/routes.ts"]
    svc["EvalsService"]
    exec["EvalRunExecutor"]
    score["scoring.ts<br/>pure metrics"]
    repo["EvalsRepository"]
  end
  engine["reviewer-core<br/>reviewPullRequest"]
  llm["LLM<br/>agent provider + model"]
  db[("eval_cases<br/>eval_runs<br/>eval_set_runs")]
  card -->|"POST /findings/:id/eval-case"| routes
  tab -->|"cases, run, run-all"| routes
  editor -->|"GET / POST / PUT /eval-cases"| routes
  dash -->|"GET /eval/dashboard"| routes
  agentPage -->|"GET /agents/:id/eval-runs"| routes
  routes -->|"getContext, then service"| svc
  svc -->|"start a run"| exec
  svc -->|"read / write rows"| repo
  exec -->|"one case at a time"| engine
  engine -->|"structured call"| llm
  exec -->|"kept findings"| score
  exec -->|"progress, result"| repo
  repo -->|"SQL"| db
```

## Set run flow

```mermaid
sequenceDiagram
  participant C as Client
  participant S as EvalsService
  participant E as EvalRunExecutor
  participant R as reviewPullRequest
  participant D as eval_set_runs
  C->>S: POST /agents/:id/eval-runs
  alt no cases / no credentials
    S-->>C: 422 (no_cases, provider_not_configured)
  else a run is already running
    S-->>C: 409 eval_run_in_progress
  else
    S->>D: insert row (snapshot of prompt, model, skills)
    S-->>C: 202 id, running, cases_total
    S->>E: runSet (not awaited)
    loop each case, in creation order
      E->>R: single-pass review, 120 s deadline
      R-->>E: kept findings, dropped count
      E->>D: progress (cases_done, results)
    end
    E->>D: close run with pooled metrics
  end
```

## Set run status

```mermaid
stateDiagram-v2
  [*] --> running : start accepted
  running --> completed : every case scored
  running --> completed_with_errors : at least one case errored
  running --> failed : executor loop crashed
  running --> failed : API restarted (boot reaper)
```

## Behaviour

### Cases

- **Ownership.** A case keeps `owner_kind='agent'` and `owner_id` = the agent id with no foreign key
  (the column is shared with skill-owned cases). Every case query joins `agents` by workspace, so a case
  of a deleted agent or another workspace is a 404 (`server/src/modules/evals/repository.ts:55-64`).
- **From a finding.** `POST /findings/:id/eval-case` needs a decided finding: accepted becomes
  `must_find`, dismissed becomes `must_not_flag`; an undecided one is a 422
  (`service.ts:139-144`). A finding that already has a case is `409 eval_case_exists` with the
  existing `case_id` (`service.ts:153-154,183-185`); the one-case-per-finding rule is also a unique
  index on `source_finding_id` (`server/src/db/schema/eval.ts:40-42`).
- **What the case stores.** Only the finding's own file of the PR diff, the PR title and body, and one
  expectation (`service.ts:156-170`). The diff is `git diff base...head`, else rebuilt from the stored
  `pr_files` patches (`service.ts:398-415`). If the file or lines are no longer in that diff the answer
  is a 422 and nothing is written (`service.ts:157-160`).
- **Splitting a diff into files.** A section starts at a `diff --git` line. A hand-written diff without
  any `diff --git` line is split by `--- ` / `+++ ` header pairs instead, ignoring pairs that sit inside a
  counted hunk body unless an `@@` line follows them (`helpers.ts:75-108`).
- **Kind is derived.** `must_find`, `must_not_flag`, or `mixed` when both sorts are present
  (`helpers.ts:210-215`); it is never stored.
- **Size and names.** A diff over 200 KB (`MAX_DIFF_BYTES`, `constants.ts:195`) is a 422 on create,
  update and from-finding; a duplicate name for the same agent is a 422 (`service.ts:80-84,101,110`).
  A name from a finding title is kebab-case with `-2`, `-3` on a clash (`helpers.ts:193-207`).
- **Edit and revision.** `PUT` bumps `revision` and clears `last_result` only when the input diff, the
  PR meta or the expectations changed; a rename keeps both (`repository.ts:150-172`). The comparison runs
  in SQL (`IS DISTINCT FROM`) against the row's old values.
- **Late results.** `setLastResult` writes only while the case is still at the revision the run used, so a
  run that finishes after an edit does not write its result onto the edited case (`repository.ts:202-212`).
  This applies to single and set runs (`service.ts:275`, `run-executor.ts:500`).
- **Delete.** Deleting a case never touches set runs: each outcome is copied into the run's `results`
  (`service.ts:115-118`).

### Running

- **What the engine gets.** The agent's system prompt, model and enabled skills, the case's parsed diff,
  its PR body as the description and a task line built from the PR title. No repo map, callers, project
  documents, memory or intent (`run-executor.ts:446-462`, `helpers.ts:226-237`). The skill block text is
  the same function reviews use (`server/src/modules/_shared/skill-block.ts:11`).
- **One case at a time.** `strategy: 'single-pass'`, `maxRetries: 2` (`constants.ts:201`), a 120 s deadline
  per case (`constants.ts:192`). The deadline both rejects the race and makes the engine's
  `checkCancelled` throw at its next step (`run-executor.ts:444-461`). A throw or timeout makes the case
  status `error` (`run-executor.ts:475-478`).
- **Unreadable expectations.** Stored expectations that do not parse as a non-empty list give an `error`
  outcome instead of an empty, always-passing case (`helpers.ts:274-277`, `run-executor.ts:437-441`).
- **Single case.** `POST /eval-cases/:id/run` is synchronous. It writes an `eval_runs` row and the case's
  `last_result`, never a set run, and answers `409 eval_run_in_progress` while the agent's set run is
  running (`service.ts:237-256`). If the case was deleted while it ran, the foreign-key violation is
  caught and the answer is 404 with nothing recorded (`repository.ts:218-226`, `service.ts:273-274`).
- **Set run.** `POST /agents/:id/eval-runs` answers 202 and continues in the background
  (`service.ts:288-318`). Order of refusals: no cases → 422 `No eval cases to run`; provider without
  credentials → 422 `provider_not_configured` naming the provider (`service.ts:206-220`); a second
  running run → 409, enforced by the partial unique index `eval_set_runs_running_uq`
  (`schema/eval.ts:111-113`, `repository.ts:231-239`).
- **Snapshot.** The run row stores agent version, provider, model, system prompt and skill versions, so a
  later edit does not rewrite history (`service.ts:303-312`).
- **Run all.** `POST /eval-runs/run-all` starts every enabled agent that can start and returns
  `started` plus `skipped` entries with a reason; one agent failing does not stop the others
  (`service.ts:328-345`).
- **Rate limits.** The two start routes share ONE counter (10/minute, `constants.ts:189`): a single
  `createRateLimit` used by a shared `preHandler` (`routes.ts:44-51,138,166`). `POST /eval-cases/:id/run`
  has its own per-route limit (`routes.ts:109`). Under `nodeEnv=test` the rate-limit plugin is not
  registered, so the shared counter is absent (`server/src/app.ts:105-106`).
- **Failure and restart.** The executor never throws: a crashed loop closes the run `failed`
  (`run-executor.ts:519-526`). On boot, any run still `running` becomes `failed`
  (`repository.ts:322-329`, `server/src/app.ts:91`).

### Scoring

Scoring is pure and makes no model call (`scoring.ts`).

- **Match.** A finding matches an expectation when the file is the same and, if the expectation names
  lines, the ranges overlap; with no lines it matches anywhere in the file (`scoring.ts:568-574`).
- **Per case.** `must_find_hit` counts `must_find` expectations with a kept finding; `noise` counts kept
  findings that land on a `must_not_flag`. The case passes when every `must_find` is hit and noise is 0
  (`scoring.ts:577-594`).
- **Pooled metrics.** Recall = Σhit / Σmust_find; precision = (Σkept − Σnoise) / Σkept; citation accuracy =
  Σkept / (Σkept + Σdropped). All three sum the counts over cases first, not average per-case ratios. A zero
  denominator is `null`, shown as an em dash, never 0 or 100 % (`scoring.ts:602-618`,
  `client/src/lib/eval-metrics.ts:17-20`).
- **Errored cases** are left out of every sum (`scoring.ts:603`). The run cost is `null` when any case
  errored or is unpriced, because an unknown cost is not $0 (`run-executor.ts:402-405`).

### Reads

- `GET /eval/dashboard` returns agents that have at least one case with their last 20 runs, plus the newest
  20 runs overall, from three queries whatever the agent count (`service.ts:368-390`,
  `repository.ts:286-303`). List queries never select `system_prompt`, `results` or `input_diff`
  (`repository.ts:17-24`).

## Client

| Surface | Where | Notes |
|---|---|---|
| "Turn into eval case" | `FindingCard/_components/EvalCaseAction/EvalCaseAction.tsx` | Shown with the Accept / Dismiss actions. Becomes an "Open eval case" link once the review's case list contains the finding; disabled with a hint while the finding is undecided; a 409 only refreshes the links (`EvalCaseAction.tsx:20-51`). |
| Evals tab | `agents/[id]/_components/AgentEditor/_components/EvalsTab/` | Tab `evals` of the agent editor, label from the `eval` namespace (`AgentEditor/constants.ts:17`). Metric tiles, regression banner, "Run all evals", one row per case with Run / Edit / Delete. |
| Case editor | `agents/[id]/evals/[caseId]/` | `caseId` `new` creates. A case that belongs to another agent or is missing shows "Not found" (`page.tsx:43-57`). |
| Eval Dashboard | `eval/` | Nav item "Eval Dashboard" under SKILLS LAB (`client/src/vendor/ui/nav.ts:47`). |
| Agent eval page | `eval/agents/[agentId]/` | Tiles, trend chart, last 20 runs; Compare is enabled only with exactly two runs checked (`AgentEvalPage/helpers.ts:15-25`), and opens `CompareView` (prompt line diff, metric deltas, "case set changed" count). |

- **Data.** One hook per route in `client/src/lib/hooks/evals.ts`. The history, set-run and dashboard queries
  refetch every 2 s while a run is `running`; the case list polls from the `running` flag its caller derives
  from the history (`evals.ts:43-50,155-156,185,194-196`).
- **Metrics.** `client/src/lib/eval-metrics.ts`: a metric dropping 1 point or more against the previous
  finished run is a regression (`REGRESSION_POINTS`, `:14,69-84`); running and failed runs are skipped when
  picking the latest and previous (`:28-36`). Cases differ between two runs when absent from one or at
  another `case_revision` (`:90-104`).
- **Catalog text only.** Every user-visible string is in `client/messages/en/eval.json`; a server error
  message is never rendered. A 409 maps to "already in progress", a 422 `provider_not_configured` to the
  missing-key text, any other 422 to a generic "rejected" text (`client/src/lib/eval-errors.ts:19-27`). The
  case editor shows a fixed catalog line for an errored run, not the run's `error` field
  (`LastRun.tsx:32`, `CaseEditor/helpers.ts:127-141`).
- **A failed first run survives the move to the case URL.** A new case is saved, run, then the editor
  replaces the URL; a failed run travels in a whitelisted `?runError=` parameter and is dropped from the URL
  once held in state (`CaseEditor.tsx:53-59,96`, `CaseEditor/helpers.ts:160-178`).
- **A stale 409 does not outlive its run.** The Evals tab and the agent page reset a 409 error once the
  history shows no running run; other failures stay (`EvalsTab.tsx:38-50`, `AgentEvalPage.tsx:38-46`).
- **Plain text only.** Diff, prompt and PR body are rendered as text or `<pre>`, never as Markdown
  (`CompareView.tsx:178`).

## Storage

```mermaid
erDiagram
  agents ||--o{ eval_cases : "owner_id, no FK"
  findings |o--o| eval_cases : "source_finding_id, set null"
  eval_cases ||--o{ eval_runs : "case_id, cascade"
  agents ||--o{ eval_set_runs : "agent_id, cascade"
  workspaces ||--o{ eval_set_runs : "workspace_id, cascade"
```

- Migration `server/src/db/migrations/0020_glossy_prism.sql` adds the `eval_set_runs` table and, on
  `eval_cases`, `source_finding_id`, `revision`, `last_result`, `created_at`, `updated_at` plus the owner
  indexes. It adds only.
- `eval_cases` is unique on `(owner_kind, owner_id, name)`; `eval_set_runs` is unique on `(agent_id)` where
  `status = 'running'` (`schema/eval.ts:49-51,111-113`).
- `eval_runs` holds single-case runs only; set-run outcomes live in `eval_set_runs.results`.

## Related

- Routes and contract: [server README, Eval pipeline](../../server/README.md); UI routes:
  [client README](../../client/README.md).
- Tests: server `evals-scoring.test.ts`, `evals-helpers.test.ts`, `evals-executor.test.ts` (unit),
  `evals-cases.it.test.ts`, `evals-runs.it.test.ts` (integration); client `eval-metrics.test.ts`,
  `hooks/evals.test.tsx`, `EvalsTab.test.tsx`, `CaseEditor.test.tsx`, `AgentEvalPage.test.tsx`,
  `EvalDashboard.test.tsx`, `EvalCaseAction.test.tsx`.
- Run the feature's tests together from the repo root with `pnpm verify:l06` (root `package.json`; scripts
  only, no dependencies).
