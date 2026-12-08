# `@devdigest/web` — the studio (Next.js 15)

The DevDigest UI: import repos, browse pull requests, run and read AI reviews,
and author agents. App Router + React Server/Client components, data via
**TanStack Query** hooks over the Fastify API. (This is the starter surface;
course lessons add the Skills, Memory, Eval, Blast/Brief, multi-agent, CI, and
dashboard screens.)

- **Stack:** Next.js 15 (App Router), React 19, TanStack Query, `next-intl`
  (messages in `messages/<locale>/*.json`), `recharts`, `mermaid`,
  `react-markdown`. UI primitives are vendored under `src/vendor/ui`
  (`@devdigest/ui`) and shared Zod contracts under `src/vendor/shared`
  (`@devdigest/shared`).
- **API base:** `NEXT_PUBLIC_API_BASE` (default `http://localhost:3001`), used by
  `src/lib/api.ts`. Every data hook lives in `src/lib/hooks/*`.
- **Run:** `pnpm dev` (`:3000`). **Test:** `pnpm test` (vitest + jsdom, fetch
  mocked — no API needed). **Typecheck:** `pnpm typecheck`.

## UI route map

Routes (`src/app/**/page.tsx`) and the API surface each leans on (via
`src/lib/hooks/*` → `src/lib/api.ts`):

```mermaid
flowchart TD
  ROOT["/"] -->|"useRepos → GET /repos"| PULLS["/repos/:repoId/pulls<br/>PR list"]
  ONB["/onboarding<br/>add repo"] -->|"POST /repos"| API[("Fastify API")]
  PULLS --> PR["/pulls/:number<br/>review detail<br/>(overview · diff · findings)"]

  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config)"]
  SETTINGS["/settings/:section<br/>API keys · models"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /reviews · /pulls/:id/comments · /pulls/:id/blast<br/>POST /pulls/:id/review · /findings/:id/(accept|dismiss)"| API
  AGENTS -->|"/agents · /agents/:id"| API
  SETTINGS -->|"/settings · /providers"| API
```

The PR detail Overview tab renders `BlastRadiusCard`
(`src/app/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/`) next to the
Intent card: a summary row, an expandable tree (`BlastTree`) and a graph view
(`BlastGraph`), with a badge plus reason when the result is degraded. Data comes from
`usePrBlast` (`src/lib/hooks/blast.ts`, `GET /pulls/:id/blast`); strings are in
`messages/en/blast.json`.

The Overview tab also renders `PrBriefCard` (`_components/PrBrief/`): summary, risks and review
focus from `usePrBrief` (`src/lib/hooks/brief.ts`, `GET|POST /pulls/:id/brief`; strings in
`messages/en/brief.json`). Its links open `?tab=diff&file=<path>&line=<n>`; `DiffTab` scrolls to
the line and flashes it. See [docs/features/10-pr-brief.md](../docs/features/10-pr-brief.md).

The eval pipeline (L06) adds one editor tab and three routes, all through `src/lib/hooks/evals.ts` (strings in
`messages/en/eval.json`, text only — no server message is rendered):

| Route | Page | API |
|-------|------|-----|
| `/agents/:id?tab=evals` | agent editor, Evals tab | `GET /agents/:id/eval-cases` · `GET|POST /agents/:id/eval-runs` · `POST /eval-cases/:id/run` |
| `/agents/:id/evals/:caseId` | case editor (`new` creates) | `GET|PUT /eval-cases/:id` · `POST /agents/:id/eval-cases` · `POST /eval-cases/:id/run` |
| `/eval` | Eval Dashboard | `GET /eval/dashboard` · `POST /eval-runs/run-all` |
| `/eval/agents/:agentId` | one agent's runs, trend, Compare | `GET /agents/:id/eval-runs` · `GET /eval-runs/:id` |

An expanded finding in the PR detail shows "Turn into eval case" (`POST /findings/:id/eval-case`,
`GET /reviews/:id/eval-cases`). See [docs/features/11-eval-pipeline.md](../docs/features/11-eval-pipeline.md).

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts). Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
