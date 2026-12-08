# Spec: Eval Pipeline — regression protection for reviewer agents

Spec ID: SPEC-2026-12-05-eval-pipeline
Status: approved
Supersedes: none
Modules: server, client (reviewer-core reused as the review engine)

## Problem and user
A user who changes an agent's prompt, model or skill cannot tell if it got better or worse; they re-run
reviews and eyeball findings [user]. Their accept / dismiss decisions already say what the agent must and
must not report — that is the dataset [user]. Nothing turns them into a repeatable, scored test, so
regressions ship unnoticed [user].

## Goals / Non-goals
- **G-1** Turn a decided finding into a frozen eval case in one click [user].
- **G-2** Run an agent over its case set; get recall, precision, citation accuracy computed in code [user].
- **G-3** See run history and compare two runs ("old prompt vs new") side by side [user].
- **G-4** One place with the latest eval state of every agent [user].
- **NG-1** Eval sets owned by a skill (D-7).
- **NG-2** "Promote vN" in the compare view (D-6).
- **NG-3** Scoring by a model (LLM-as-judge) [user].
- **NG-4** Memory, project documents, repo map / callers and PR intent in eval runs (D-8).
- **NG-5** Date-range filter and agent dropdown on the agent's eval page; it shows the last 20 runs (D-6).
- **NG-6** "Learn" and "Reply to author" on the finding card [screenshot:1.png].

## User stories
- **US-1** As a user, I want an accepted finding to become a "must find X at file:line" case in one click, so that it stays found.
- **US-2** As a user, I want a dismissed finding to become a "must NOT comment on Y" case, so that noise stays away.
- **US-3** As a user, I want to see an agent's cases, so that I know what it is tested on.
- **US-4** As a user, I want to write, edit and run one case by hand, so that I can debug a scenario.
- **US-5** As a user, I want to run the agent over all its cases, so that I get one comparable result.
- **US-6** As a user, I want recall / precision / citation_accuracy per run, so that I see if it broke.
- **US-7** As a user, I want run history and a two-run compare with the prompt diff, so that I see what a change did.
- **US-8** As a user, I want an Eval Dashboard of all agents and a run-all, so that I see regressions across agents.

## Workflow and module interaction

```mermaid
sequenceDiagram
  actor U as User
  participant W as Studio (client)
  participant A as API (server)
  participant E as Review engine
  U->>W: Turn into eval case
  W->>A: create case from finding
  A->>A: freeze file hunks + PR title/body, kind from decision
  A-->>W: case | 409 existing | 422
  U->>W: Run all evals / Run eval / Run all agents
  W->>A: POST /agents/:id/eval-runs
  A-->>W: set run id, running | 409 | 422
  loop each case: frozen input + agent version config
    A->>E: review
    E-->>A: kept + grounding-dropped findings
    A->>A: score in code (no model)
  end
  W->>A: poll set run until finished
  A-->>W: metrics, per-case results, version info
```

| Contract | From → to | Fields (required unless marked optional) | Errors |
|---|---|---|---|
| Case from finding | client → API | finding id → case | 404; 409 + case id; 422 |
| Case CRUD | client → API | name; diff; PR title, body (opt.); expectations [{kind must_find / must_not_flag, file, start_line, end_line, severity, category, title — opt. except kind, file}]; source finding id (opt.); last single-run result (opt.) | 404; 422 |
| Run one case | client → API | → pass, expected / actual count, findings, duration ms, cost USD (nullable) | 404; 409; 422 |
| `POST /agents/:id/eval-runs` [user] | client → API | → set run id, status `running`, cases total | 404; 409; 422; 429 |
| Set run | API → client | id, agent, version, model, skill versions, started / finished at, status `running` / `completed` / `completed_with_errors` / `failed`, cases done / total, recall, precision, citation_accuracy (nullable), passed, cost (nullable), per case {pass / fail / error, expected / actual count} | 404 |
| History, dashboard | API → client | last 20 set runs per agent; agents with cases + latest run; newest 20 runs | — |
| Run all agents | client → API | → started agent ids; skipped {agent, `already_running` / `no_cases`} | 429 |

Both `shared` copies change. New UI strings only; no e2e-matched text changes. MCP untouched.

## Acceptance criteria (EARS)
"Eval views" = the agent editor's Evals tab, the Eval Dashboard, the agent's eval page.

Case from a finding
- **AC-1** [must] WHEN the user clicks "Turn into eval case" on an accepted finding, the API shall add to the agent's set a case with one must_find on the finding's file and lines.
- **AC-2** [must] WHEN the user clicks "Turn into eval case" on a dismissed finding, the API shall add to the agent's set a case with one must_not_flag on the finding's file and lines.
- **AC-3** [must] WHEN a case is created from a finding, the API shall freeze as input all hunks of the finding's file plus the PR title and body.
- **AC-4** [must] WHILE a finding is undecided, the finding card shall show "Turn into eval case" disabled with the hint "Accept or dismiss first".
- **AC-5** [must] IF the finding already has a case, THEN the finding card shall show "Open eval case" linking to it.
- **AC-6** [must] IF the finding's file or lines are no longer in the PR's diff, THEN the API shall answer 422 "The PR diff changed since this review" and create nothing.
- **AC-7** [must] The API shall keep a case's expectation when the finding's decision changes later.

Case list and manual authoring
- **AC-8** [must] WHEN the user opens the Evals tab, the tab shall list every case with name, kind, severity · category, last result (passed / failed / error / never run), "expected N findings, got M".
- **AC-9** [must] WHILE the set has no cases, the Evals tab shall show "No eval cases yet" and point to "Turn into eval case" / "New eval case".
- **AC-10** [must] WHILE eval data loads, every eval view shall show a placeholder of its final layout.
- **AC-11** [must] IF loading eval data fails, THEN the eval view shall show an error banner with Retry and keep data already shown.
- **AC-12** [must] WHEN the user saves the case editor with a name, a diff and valid expected output, the API shall store the case in the agent's set.
- **AC-13** [must] IF the expected output is not a non-empty JSON list of entries with `kind` (must_find / must_not_flag) and `file`, THEN the case editor shall show "invalid JSON" and keep Save disabled.
- **AC-14** [should] WHEN the user clicks "Finding skeleton", the case editor shall append a must_find entry template.
- **AC-15** [must] WHEN the user confirms deleting a case, the API shall remove it from the set and leave past set-run numbers unchanged.
- **AC-16** [must] The case editor's Files tab shall list read-only the file paths found in the diff (OQ-3).

Single-case run
- **AC-17** [must] WHEN the user runs one case (Run, "Run case", Run on save), the studio shall show the result on that case only, outside set-run history, tiles, trends and compare.
- **AC-18** [should] WHERE "Run on save" is on, the case editor shall run the case right after a successful save.

Set run
- **AC-19** [must] WHEN the user clicks "Run all evals" or "Run eval", the API shall start one set run over all cases of the set with the agent's current version.
- **AC-20** [must] WHILE a set run is running, the agent's eval views shall show "Running n/N" with its run buttons disabled.
- **AC-21** [must] IF a set run of the agent is already running, THEN the studio shall show "An eval run is already in progress" (API: 409).
- **AC-22** [must] IF the set has no cases, THEN the API shall answer 422 "No eval cases to run".
- **AC-23** [must] The review engine shall get per case only the frozen input plus the agent version's prompt, model and linked skills.
- **AC-24** [must] WHEN a set run finishes, the agent's eval page shall show its version, model, skill versions, duration and cost.
- **AC-25** [must] IF one case's review fails or times out, THEN the set run shall mark it "error" and finish the rest as "completed with errors".
- **AC-26** [must] IF the agent's provider has no credentials, THEN the API shall answer 422 naming the provider.
- **AC-50** [must] IF the API restarts during a set run, THEN the agent's eval page shall show that run as "failed".

Scoring (code only)
- **AC-27** [must] The scorer shall match a finding to an expectation when the files are equal and the line ranges overlap; a must_not_flag without lines covers its file.
- **AC-28** [must] The scorer shall set recall to satisfied must_find / all must_find of the run's non-error cases.
- **AC-29** [must] The scorer shall set precision to 1 − (kept findings matching a must_not_flag of their case) / (all kept findings), pooled (D-2).
- **AC-30** [must] The scorer shall set citation_accuracy to grounding-kept / (kept + grounding-dropped) findings, pooled.
- **AC-31** [must] The scorer shall pass a case when each must_find is matched and no must_not_flag is; error cases count as not passed.
- **AC-32** [must] IF a metric has a zero denominator, THEN the studio shall show "—" and leave it out of trends and deltas.
- **AC-33** [must] The scorer shall make no LLM call.

History, compare and dashboards
- **AC-34** [must] WHEN the Evals tab loads, it shall show the 3 metrics and traces passed of the latest set run, each with its change in points vs the previous one.
- **AC-35** [must] WHEN the user opens "Eval Dashboard" in the sidebar, the page shall list each agent with ≥ 1 case (model, last run version / time, passed / total, the 3 metrics, 20-run sparkline) and the newest 20 set runs.
- **AC-36** [must] WHILE no agent has a case, the Eval Dashboard shall show "No eval cases yet" with a link to Agents.
- **AC-37** [must] WHEN the user opens an agent from the Eval Dashboard, its eval page shall show metric tiles, the trend and the last 20 set runs (ran at, version, 3 metrics, pass, cost) with checkboxes.
- **AC-38** [must] WHILE exactly two set runs are checked, the agent's eval page shall enable Compare.
- **AC-39** [must] WHEN the user clicks Compare, the compare view shall show older → newer metrics and cost with signed deltas, the system prompt diff, and a line naming model or skill-version changes.
- **AC-40** [should] IF the case set differs between the compared runs, THEN the compare view shall show "Case set changed: n cases differ".
- **AC-41** [should] IF a metric of the latest set run is ≥ 1 point below the previous, THEN the agent's eval views shall show a banner like "Precision dipped 2pts on v7".
- **AC-42** [must] WHEN the user clicks "Run all agents", the API shall start a set run (as AC-19) for each enabled agent with ≥ 1 case and no run in progress.
- **AC-43** [must] WHEN "Run all agents" returns, the Eval Dashboard shall show "Started n · already running m · no cases k".
- **AC-44** [must] IF an agent, case or run is in another workspace or deleted, THEN the studio shall show "Not found" with a link back (API: 404).
- **AC-45** [must] IF a diff or prompt contains markup, THEN the case and compare views shall render it as plain text.

Acceptance of the lesson
- **AC-46** [must] WHEN the lesson is accepted, the demo agent's Evals tab shall list ≥ 8 cases from real findings, ≥ 1 of each kind [user].
- **AC-47** [must] WHEN the user compares set runs before / after a system-prompt change, the compare view shall show a non-zero recall or precision delta [user].
- **AC-48** [must] WHEN the user compares set runs before / after a deliberately broken prompt, the compare view shall show a precision drop [user].
- **AC-49** [must] WHEN the user runs `pnpm verify:l06` at the repository root, the command shall run scoring (incl. no LLM call), case / set-run API and Evals UI tests plus both typechecks and exit 0.

## Edge cases
- **EC-1** Finding not decided → AC-4
- **EC-2** Second click on the same finding → AC-5
- **EC-3** Decision flipped after the case was made → AC-7
- **EC-4** PR force-pushed; file or lines gone from the diff → AC-6
- **EC-5** Run started twice (two tabs, double click) → AC-21
- **EC-6** Empty set → AC-22, AC-9
- **EC-7** LLM error, timeout or unparsable output on one case → AC-25
- **EC-8** No API key for the provider → AC-26
- **EC-9** Run with zero findings or no must_find → AC-32
- **EC-10** Case edited or deleted between two compared runs → AC-40, AC-15
- **EC-11** Skill edited without an agent version bump → AC-24, AC-39
- **EC-12** Invalid or empty expected JSON → AC-13
- **EC-13** Agent deleted or another workspace → AC-44
- **EC-14** Some agents already running on "Run all agents" → AC-43
- **EC-15** API restarted during a set run → AC-50
- **EC-16** Single-case runs mixed with set runs → AC-17

## Non-functional requirements
- **NFR-1** [must] The scorer shall score a set run of 50 cases with 0 LLM calls within 200 ms.
- **NFR-2** [must] A set run shall make at most 3 LLM calls per case (one review pass plus structured-output retries).
- **NFR-3** [must] WHEN the user opens the Eval Dashboard with 10 agents × 20 set runs, the page shall show its data within 1 s on the seeded dataset.
- **NFR-4** [must] IF more than 10 set-run or run-all starts arrive per minute per workspace, THEN the API shall answer 429.
- **NFR-5** [must] IF a case's diff exceeds 200 KB, THEN the API shall reject the case with 422.
- **NFR-6** [must] WHEN the API boots, it shall mark set runs left `running` by a previous process as `failed` within 5 s.
- **NFR-7** [must] The studio shall take 100 % of new user-visible strings from the eval messages catalog.
- **NFR-8** [must] The studio shall show pass / fail / error as icon plus text and give 100 % of icon-only buttons an accessible label.

## Inputs and provenance
| Source | What was taken from it |
|---|---|
| [user] L06 brief, 2026-12-05 | stories, scoring, route, frozen inputs, UI, experiment, acceptance, `pnpm verify:l06` |
| [screenshot:1.png]–[screenshot:6.png] | card action, dashboard, agent page, compare, Evals tab, case editor |
| [code:server/src/db/schema/eval.ts:7-35] | per-case runs only; no set run, version, kind, source |
| [code:server/src/vendor/shared/contracts/eval-ci.ts:20-89] | existing eval contracts |
| [code:server/src/modules/agents/repository.ts:147-200] | agent versions snapshot prompt, model, skills |
| [code:server/src/db/schema/skills.ts:34-47] | skills versioned separately |
| [code:server/src/modules/reviews/findings.ts:11-34] | accept / dismiss only |
| [code:reviewer-core/src/grounding.ts:52-84] | grounding drops findings; run returns kept + dropped |
| [code:server/src/modules/reviews/run-executor.ts:98] | PR diff loaded live, not stored |
| [code:client/messages/en/eval.json:1-84] | eval strings, nav label exist |

## Untrusted inputs
| Source | Reaches | Requirement |
|---|---|---|
| PR diff, title, body frozen in a case | LLM prompt, case view | AC-45, NFR-5; fenced as untrusted like in reviews (AC-23) |
| Hand-typed diff and expected JSON | API, scorer, LLM prompt | AC-13, NFR-5 |
| LLM output in an eval run | scorer, case results | AC-25 |
| Agent system prompt | compare view | AC-45 |

## Decisions
- **D-1** 2026-12-05 — Extend the given schema? → Yes, generated migration: set run with version snapshot; kind + source finding per case; both `shared` copies [user].
- **D-2** 2026-12-05 — Precision → 1 − must_not_flag hits / kept findings; unmatched not noise; pooled [user].
- **D-3** 2026-12-05 — `verify:l06` → scripts-only root manifest, no deps, no workspace; coverage AC-49 [user].
- **D-4** 2026-12-05 — File name → dated convention, not `eval-pipeline.md` [user].
- **D-5** 2026-12-05 — Case input → all hunks of the finding's file + PR title, body [user].
- **D-6** 2026-12-05 — Agent page (20 runs, no filter / dropdown), compare w/o Promote, banner, manual authoring + single-case runs, Run all agents → included [user].
- **D-7** 2026-12-05 — Defaults accepted: disabled until decided; one case per finding; frozen expectation; async run + 409; errors out of denominators; "—"; frozen input; no skill sets [user].
- **D-8** 2026-12-05 — No memory, docs, repo-intel, intent in eval runs [user, D-7].

## Open questions
- **OQ-1** Case name from a finding — default: kebab-case of the title, `-2`, `-3` on clash; affects AC-1, AC-2 [assumption].
- **OQ-2** "Expect no findings" case — default: must_not_flag without lines per file; empty list rejected; affects AC-13, AC-27 [assumption].
- **OQ-3** Files tab — default: read-only paths from the diff, no extra contents to the engine; affects AC-16 [assumption].
- **OQ-4** Per-case review timeout — default: 120 s, then "error"; affects AC-25 [assumption].
- **OQ-5** Cases in one set run — default: one at a time; affects AC-20, NFR-2 [assumption].
- **OQ-6** "Run all agents" scope — default: enabled agents only; affects AC-42 [assumption].

## Traceability
| Req | Covers | Edge cases | Verify |
|---|---|---|---|
| AC-1 | US-1, G-1 | — | accepted finding → must_find case in Evals tab |
| AC-2 | US-2, G-1 | — | dismissed finding → must_not_flag case |
| AC-3 | G-1 | — | case view: that file's hunks + PR title/body |
| AC-4 | US-1 | EC-1 | undecided → button disabled + hint |
| AC-5 | US-1 | EC-2 | repeat → 409 + id; "Open eval case" |
| AC-6 | US-1 | EC-4 | file not in diff → 422, no case |
| AC-7 | US-1, US-2 | EC-3 | flip decision → kind unchanged |
| AC-8 | US-3 | — | Evals tab lists cases + results |
| AC-9 | US-3 | EC-6 | no cases → empty text |
| AC-10 | US-3, US-8 | — | slow API → placeholders |
| AC-11 | US-3, US-8 | — | API down → banner + Retry |
| AC-12 | US-4 | — | save manual case → listed |
| AC-13 | US-4 | EC-12 | broken JSON → message, Save disabled |
| AC-14 | US-4 | — | skeleton → entry appended |
| AC-15 | US-4 | EC-10 | delete → gone; old runs same |
| AC-16 | US-4 | — | Files tab lists diff paths |
| AC-17 | US-4, G-3 | EC-16 | run one case → history count unchanged |
| AC-18 | US-4 | — | Run on save → result after save |
| AC-19 | US-5, G-2 | — | POST /agents/:id/eval-runs → run id |
| AC-20 | US-5 | — | during run → "Running n/N" |
| AC-21 | US-5 | EC-5 | second start → 409 + message |
| AC-22 | US-5 | EC-6 | empty set → 422 |
| AC-23 | US-5, G-2 | — | inspection: run trace has no memory/docs/map/intent |
| AC-24 | US-7 | EC-11 | finished run shows version, skills, cost |
| AC-25 | US-5 | EC-7 | mocked LLM error on one case → error, run completes |
| AC-26 | US-5 | EC-8 | no key → 422 naming provider |
| AC-27 | US-6, G-2 | — | scorer: overlap / none / other file |
| AC-28 | US-6 | — | scorer: 3 of 4 must_find → 0.75 |
| AC-29 | US-6 | — | scorer: 1 hit of 5 findings → 0.8 |
| AC-30 | US-6 | — | scorer: 4 kept, 1 dropped → 0.8 |
| AC-31 | US-6 | — | scorer: pass / fail; error not passed |
| AC-32 | US-6 | EC-9 | zero findings → "—" |
| AC-33 | G-2 | — | scorer with LLM spy → 0 calls |
| AC-34 | US-6 | — | tiles = latest run + deltas |
| AC-35 | US-8, G-4 | — | dashboard: agents + 20 runs |
| AC-36 | US-8 | — | no cases → empty text |
| AC-37 | US-7, G-3 | — | agent page: tiles, trend, 20 runs |
| AC-38 | US-7 | — | 1 or 3 checked → Compare disabled |
| AC-39 | US-7, G-3 | EC-11 | compare: deltas + prompt diff + change line |
| AC-40 | US-7 | EC-10 | case added between runs → notice |
| AC-41 | US-7 | — | precision −2 pts → banner |
| AC-42 | US-8 | — | Run all agents → run per eligible agent |
| AC-43 | US-8 | EC-14 | one running → counted as already running |
| AC-44 | G-3 | EC-13 | other workspace id → 404, "Not found" |
| AC-45 | G-1, G-3 | — | `<b>` in prompt → shown literally |
| AC-46 | G-1 | — | inspection: ≥ 8 cases, both kinds |
| AC-47 | G-3 | — | manual experiment: two prompts → delta ≠ 0 |
| AC-48 | G-3 | — | manual experiment: broken prompt → precision drops |
| AC-49 | G-2 | — | `pnpm verify:l06` at root → exit 0 |
| AC-50 | US-5 | EC-15 | restart mid-run → run shows failed |
| NFR-1 | G-2 | — | scorer: 50 cases < 200 ms, 0 calls |
| NFR-2 | G-2 | — | mocked LLM count ≤ 3 × cases |
| NFR-3 | G-4 | — | seeded 10 × 20 → data within 1 s |
| NFR-4 | G-2 | — | 11th start in a minute → 429 |
| NFR-5 | US-4 | — | 201 KB diff → 422 |
| NFR-6 | US-5 | EC-15 | boot after kill → status failed < 5 s |
| NFR-7 | G-4 | — | inspection: no literal UI strings |
| NFR-8 | US-3 | — | axe check on Evals tab + dashboard |
