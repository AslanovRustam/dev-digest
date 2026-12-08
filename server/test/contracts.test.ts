import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  PrIntentRecord,
  PrIntentResponse,
  PrBrief,
  BlastRadius,
  Risks,
  PrHistory,
  SmartDiff,
  SmartDiffRole,
  Conformance,
  Onboarding,
  EvalRun,
  MemoryItem,
  RunTrace,
  RunStats,
  Settings,
  Repo,
  PrDetail,
  RunFindingsResponse,
  BlastRadiusResponse,
  ContextDocList,
  ContextAttachments,
  ContextAttachmentsSet,
  ContextSaveRequest,
  EvalCaseBody,
  EvalExpectation,
  EvalSetRunDetail,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('Intent layer contracts', () => {
  const record = {
    pr_id: 'p1',
    intent: 'Adds rate limiting',
    in_scope: ['limiter'],
    out_of_scope: [],
    confidence: 'medium',
    sources: [
      { kind: 'issue', ref: '#12', status: 'used', reason: null, chars: 120, truncated: false },
    ],
    missing_context: ['PR description is empty'],
    risk_areas: [{ kind: 'dependency', label: 'New dependency: ioredis', origin: 'code' }],
    head_sha: 'abc1234',
    provider: 'openrouter',
    model: 'deepseek/deepseek-v4-flash',
    tokens_in: 10,
    tokens_out: 5,
    cost_usd: null,
    duration_ms: 100,
    derived_at: '2026-01-01T00:00:00.000Z',
  };

  it('parses PrIntentRecord / PrIntentResponse with risk_areas', () => {
    expect(PrIntentRecord.parse(record).risk_areas[0]!.origin).toBe('code');
    expect(
      PrIntentResponse.parse({ intent: record, pr_head_sha: 'abc1234', stale: false }).stale,
    ).toBe(false);
    expect(PrIntentResponse.parse({ intent: null, pr_head_sha: 'x', stale: false }).intent).toBeNull();
  });

  it('rejects an unknown risk kind and a missing risk_areas on the record', () => {
    expect(() =>
      PrIntentRecord.parse({ ...record, risk_areas: [{ kind: 'nope', label: 'x', origin: 'code' }] }),
    ).toThrow();
    const { risk_areas: _omit, ...rest } = record;
    expect(() => PrIntentRecord.parse(rest)).toThrow();
  });

  it('keeps the old-shape Intent (and PrBrief intent) valid', () => {
    expect(Intent.parse({ intent: 'x', in_scope: [], out_of_scope: [] }).risk_areas).toBeUndefined();
    const old = { intent: 'x', in_scope: ['a'], out_of_scope: [] };
    expect(PrBrief.shape.intent.parse(old)).toEqual(old);
  });

  it('parses a full PrBrief and rejects a focus line of 0', () => {
    const brief = {
      summary: 's',
      risks: [{ kind: 'auth', title: 't', explanation: 'e', severity: 'high', file_refs: ['a.ts'] }],
      review_focus: [{ file: 'a.ts', line: 3, reason: 'r' }],
      history: [],
      head_sha: 'abc1234',
      generated_at: '2026-01-01T00:00:00.000Z',
      provider: 'openrouter',
      model: 'm',
      tokens_in: 10,
      tokens_out: 5,
      attempts: 1,
      inputs: [{ source: 'diff', status: 'used', tokens: 100 }],
    };
    expect(PrBrief.parse(brief).summary).toBe('s');
    expect(() =>
      PrBrief.parse({ ...brief, review_focus: [{ file: 'a.ts', line: 0, reason: 'r' }] }),
    ).toThrow();
  });

  it('Finding.scope is optional and limited to in/out', () => {
    const base = {
      id: 'f',
      severity: 'WARNING',
      category: 'bug',
      title: 't',
      file: 'a.ts',
      start_line: 1,
      end_line: 1,
      rationale: 'r',
      confidence: 0.5,
    };
    expect(Finding.parse(base).scope).toBeUndefined();
    expect(Finding.parse({ ...base, scope: 'out' }).scope).toBe('out');
    expect(() => Finding.parse({ ...base, scope: 'maybe' })).toThrow();
  });
});

describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('SmartDiffRole accepts tests and docs, rejects unknown roles', () => {
    expect(SmartDiffRole.parse('tests')).toBe('tests');
    expect(SmartDiffRole.parse('docs')).toBe('docs');
    expect(() => SmartDiffRole.parse('vendor')).toThrow();
  });

  it('Conformance / Onboarding / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      Onboarding.parse({
        sections: [{ kind: 'architecture', title: 'T', body: 'b', links: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      EvalRun.parse({
        recall: 0.82,
        precision: 0.91,
        citation_accuracy: 0.95,
        traces_passed: 17,
        traces_total: 20,
        duration_ms: 12000,
        cost_usd: 0.23,
        per_trace: [{ name: 't01', pass: true, expected: 'x', actual: 'x' }],
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, cost_usd: 0.06, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
    expect(trace.stats.cost_usd).toBe(0.06);
  });

  it('RunStats tolerates pre-L01 traces without cost_usd (unknown, not $0)', () => {
    const stats = RunStats.parse({ duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' });
    expect(stats.cost_usd).toBeUndefined();
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });
});

describe('RunFindingsResponse contract', () => {
  const finding = {
    id: 'f1',
    severity: 'CRITICAL',
    category: 'bug',
    title: 'Off-by-one',
    file: 'src/a.ts',
    start_line: 11,
    end_line: 14,
    rationale: 'why',
    suggestion: null,
    confidence: 0.9,
    review_id: 'rv1',
    accepted_at: null,
    dismissed_at: null,
  };
  const done = {
    run_id: 'r1',
    pr_id: 'p1',
    agent_id: 'a1',
    agent_name: 'Security',
    status: 'done',
    error: null,
    review_id: 'rv1',
    verdict: 'request_changes',
    summary: 'needs work',
    score: 40,
    blockers: 1,
    findings: [finding],
  };

  it('parses a finished run with findings', () => {
    expect(RunFindingsResponse.parse(done).findings).toHaveLength(1);
  });

  it('parses a running run that has no review yet', () => {
    expect(() =>
      RunFindingsResponse.parse({
        ...done,
        status: 'running',
        review_id: null,
        verdict: null,
        summary: null,
        score: null,
        blockers: null,
        findings: [],
      }),
    ).not.toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() => RunFindingsResponse.parse({ ...done, status: 'queued' })).toThrow();
  });
});

describe('BlastRadiusResponse contract', () => {
  const base = {
    changed_symbols: [{ name: 'run', file: 'a.ts', kind: 'function' }],
    downstream: [
      {
        symbol: 'run',
        callers: [{ name: 'main', file: 'b.ts', line: 3 }],
        endpoints_affected: [],
        crons_affected: [],
      },
    ],
    summary: '1 changed symbol, 1 caller',
    stats: { symbols: 1, callers: 1, endpoints: 0, crons: 0 },
  };

  it('parses a non-degraded response', () => {
    expect(() =>
      BlastRadiusResponse.parse({ ...base, degraded: false, reason: null, indexed_sha: 'abc' }),
    ).not.toThrow();
  });

  it('parses a degraded response', () => {
    expect(() =>
      BlastRadiusResponse.parse({ ...base, degraded: true, reason: 'index_partial', indexed_sha: null }),
    ).not.toThrow();
  });

  it('rejects a reason outside the enum', () => {
    expect(() =>
      BlastRadiusResponse.parse({ ...base, degraded: true, reason: 'nope', indexed_sha: null }),
    ).toThrow();
  });
});

describe('Project Context contracts (L05)', () => {
  const trace = {
    config: { agent: 'Security Reviewer', model: 'gpt-4.1' },
    stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' },
    prompt_assembly: { system: 's', user: 'u' },
    tool_calls: [],
    raw_output: '{}',
    memory_pulled: [],
    specs_read: [],
    log: [],
  };

  it('a pre-L05 trace without context_documents still parses', () => {
    expect(RunTrace.parse(trace).context_documents).toBeUndefined();
  });

  it('parses context_documents with every status', () => {
    const parsed = RunTrace.parse({
      ...trace,
      specs_read: ['specs/a.md', 'docs/b.md'],
      context_documents: [
        { path: 'specs/a.md', tokens: 120, status: 'injected', via: null },
        { path: 'docs/b.md', tokens: 8000, status: 'truncated', via: 'pr-quality-rubric' },
        { path: 'docs/c.md', tokens: null, status: 'dropped', reason: 'budget', via: null },
        { path: 'docs/d.md', tokens: null, status: 'skipped', reason: 'symlink', via: null },
      ],
    });
    expect(parsed.context_documents).toHaveLength(4);
  });

  it('rejects an unknown context document status', () => {
    expect(() =>
      RunTrace.parse({
        ...trace,
        context_documents: [{ path: 'a.md', tokens: 1, status: 'read', via: null }],
      }),
    ).toThrow();
  });

  it('ContextDocList parses the not-cloned state', () => {
    expect(() =>
      ContextDocList.parse({ state: 'not_cloned', scanned_at: null, total: 0, roots: ['specs'], documents: [] }),
    ).not.toThrow();
  });

  it('ContextAttachments parses inherited and uncounted rows', () => {
    expect(() =>
      ContextAttachments.parse({
        items: [
          { path: 'specs/a.md', via_skill: null, status: 'present', tokens: 10, truncated: false, dropped: false },
          { path: 'docs/b.md', via_skill: 'rubric', status: 'unknown', tokens: null, truncated: false, dropped: false },
        ],
        total_tokens: 10,
        requested_tokens: 10,
        budget: 24000,
      }),
    ).not.toThrow();
  });

  it('ContextAttachmentsSet rejects more than 100 paths', () => {
    const paths = Array.from({ length: 101 }, (_, i) => `specs/${i}.md`);
    expect(ContextAttachmentsSet.safeParse({ paths }).success).toBe(false);
    expect(ContextAttachmentsSet.safeParse({ paths: paths.slice(0, 100) }).success).toBe(true);
  });

  it('ContextSaveRequest rejects an unknown mode and a 201-char message', () => {
    const base = { path: 'specs/a.md', text: '# A' };
    expect(ContextSaveRequest.safeParse({ ...base, mode: 'delete' }).success).toBe(false);
    expect(ContextSaveRequest.safeParse({ ...base, mode: 'create', message: 'x'.repeat(201) }).success).toBe(false);
    expect(ContextSaveRequest.safeParse({ ...base, mode: 'update', base_version: 'abc' }).success).toBe(true);
  });
});

describe('Eval pipeline contracts', () => {
  const expectation = { kind: 'must_find', file: 'src/a.ts', start_line: 3, end_line: 5, severity: 'WARNING' };
  const body = { name: 'sql injection', input_diff: 'diff --git a/src/a.ts b/src/a.ts', expectations: [expectation] };

  it('EvalCaseBody parses a valid body', () => {
    expect(EvalCaseBody.safeParse(body).success).toBe(true);
  });

  it('EvalCaseBody rejects an empty expectation list', () => {
    expect(EvalCaseBody.safeParse({ ...body, expectations: [] }).success).toBe(false);
  });

  it('EvalExpectation rejects a missing kind and an inverted line range', () => {
    const { kind: _kind, ...noKind } = expectation;
    expect(EvalExpectation.safeParse(noKind).success).toBe(false);
    expect(EvalExpectation.safeParse({ ...expectation, start_line: 9, end_line: 2 }).success).toBe(false);
    expect(EvalExpectation.safeParse({ kind: 'must_not_flag', file: 'src/a.ts' }).success).toBe(true);
  });

  it('EvalSetRunDetail parses a running run with no metrics yet', () => {
    expect(
      EvalSetRunDetail.safeParse({
        id: 'r1',
        agent_id: 'a1',
        agent_name: 'Reviewer',
        agent_version: 2,
        provider: 'openai',
        model: 'gpt-4o',
        skill_versions: [{ skill_id: 's1', name: 'security', version: 1 }],
        status: 'running',
        started_at: '2026-12-05T00:00:00Z',
        cases_done: 0,
        cases_total: 8,
        system_prompt: 'You review code.',
        results: [],
      }).success,
    ).toBe(true);
  });
});
