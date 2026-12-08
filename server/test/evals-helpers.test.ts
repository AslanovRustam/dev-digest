/**
 * Eval helpers (`modules/evals/helpers.ts`) — pure: diff slicing, line checks,
 * case naming and kind, and parity of the skill block with the review's.
 */
import { describe, it, expect } from 'vitest';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import {
  caseNameFromTitle,
  deriveKind,
  diffByteSize,
  diffPaths,
  evalTaskLine,
  fileSection,
  findingExpectation,
  linesInDiff,
  normalizeDiffPath,
  parseExpectations,
  rawFromPrFiles,
} from '../src/modules/evals/helpers.js';
import { formatSkillBlock } from '../src/modules/_shared/skill-block.js';
import { formatSkillBlock as reviewSkillBlock, taskLine } from '../src/modules/reviews/helpers.js';

const RAW = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,2 +1,3 @@',
  ' one',
  '+two',
  ' three',
  'diff --git a/src/b.ts b/src/b.ts',
  '--- a/src/b.ts',
  '+++ b/src/b.ts',
  '@@ -10,2 +10,2 @@',
  '-old',
  '+new',
  ' same',
].join('\n');

describe('fileSection / diffPaths', () => {
  it('cuts out one file with its header and hunks', () => {
    const a = fileSection(RAW, 'src/a.ts')!;
    expect(a.startsWith('diff --git a/src/a.ts b/src/a.ts')).toBe(true);
    expect(a).toContain('+two');
    expect(a).not.toContain('src/b.ts');
    expect(fileSection(RAW, 'src/b.ts')).toContain('+new');
  });
  it('is null for a file the diff does not touch', () => {
    expect(fileSection(RAW, 'src/c.ts')).toBeNull();
  });
  it('lists every path once', () => {
    expect(diffPaths(RAW)).toEqual(['src/a.ts', 'src/b.ts']);
    expect(diffPaths('--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a\n+b')).toEqual(['x.ts']);
  });
  it('does not read an added "+++ " line inside a hunk as a file header', () => {
    const raw = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,1 +1,2 @@',
      ' one',
      '++++ note',
      'diff --git a/src/b.ts b/src/b.ts',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -1,1 +1,1 @@',
      '+++ not-a-file',
    ].join('\n');
    expect(diffPaths(raw)).toEqual(['src/a.ts', 'src/b.ts']);
    expect(fileSection(raw, 'src/a.ts')).toContain('++++ note');
    expect(fileSection(raw, 'src/a.ts')).not.toContain('src/b.ts');
    expect(fileSection(raw, 'src/b.ts')).toContain('+++ not-a-file');
    expect(fileSection(raw, 'not-a-file')).toBeNull();
  });
  it('splits a hand-written multi-file diff without "diff --git" lines', () => {
    const raw = [
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,1 +1,2 @@',
      ' one',
      '+two',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -1,1 +1,2 @@',
      ' uno',
      '+dos',
    ].join('\n');
    expect(diffPaths(raw)).toEqual(['src/a.ts', 'src/b.ts']);
    expect(fileSection(raw, 'src/a.ts')).toContain('+two');
    expect(fileSection(raw, 'src/a.ts')).not.toContain('src/b.ts');
    expect(fileSection(raw, 'src/b.ts')).toContain('+dos');
    expect(linesInDiff(raw, 'src/b.ts', 2, 2)).toBe(true);
  });
  it('R-52: in a hand-written diff, a removed "-- x" followed by an added "++ y" inside a hunk is content', () => {
    const raw = [
      '--- a/db.sql',
      '+++ b/db.sql',
      '@@ -1,2 +1,2 @@',
      ' select 1;',
      '--- old comment',
      '+++ new comment',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -1 +1,2 @@',
      ' uno',
      '+dos',
    ].join('\n');
    expect(diffPaths(raw)).toEqual(['db.sql', 'src/b.ts']);
    expect(fileSection(raw, 'db.sql')).toContain('+++ new comment');
    expect(fileSection(raw, 'src/b.ts')).toContain('+dos');
  });
  it('R-52: a hand-written hunk header with wrong line counts does not swallow the next file', () => {
    const raw = [
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -10,6 +10,7 @@',
      '+x',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -1 +1,2 @@',
      '+y',
    ].join('\n');
    expect(diffPaths(raw)).toEqual(['src/a.ts', 'src/b.ts']);
    expect(fileSection(raw, 'src/b.ts')).toContain('+y');
  });
  it('keeps the path of a deleted file (its +++ is /dev/null)', () => {
    const raw = 'diff --git a/gone.ts b/gone.ts\n--- a/gone.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x';
    expect(diffPaths(raw)).toEqual(['gone.ts']);
  });
  it('reads git-quoted non-ASCII paths, and fileSection, diffPaths and linesInDiff agree', () => {
    const raw = [
      'diff --git "a/src/caf\\303\\251.ts" "b/src/caf\\303\\251.ts"',
      '--- "a/src/caf\\303\\251.ts"',
      '+++ "b/src/caf\\303\\251.ts"',
      '@@ -1,1 +1,2 @@',
      ' one',
      '+two',
      'diff --git a/src/b.ts b/src/b.ts',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -1,1 +1,1 @@',
      '+new',
    ].join('\n');
    expect(diffPaths(raw)).toEqual(['src/café.ts', 'src/b.ts']);
    expect(fileSection(raw, 'src/café.ts')).toContain('+two');
    expect(fileSection(raw, 'src/café.ts')).not.toContain('src/b.ts');
    expect(linesInDiff(raw, 'src/café.ts', 2, 2)).toBe(true);
  });
  it('finds the section of a finding file kept in git-quoted form', () => {
    const raw = [
      'diff --git "a/src/caf\\303\\251.ts" "b/src/caf\\303\\251.ts"',
      '--- "a/src/caf\\303\\251.ts"',
      '+++ "b/src/caf\\303\\251.ts"',
      '@@ -1,1 +1,2 @@',
      ' one',
      '+two',
    ].join('\n');
    const quoted = '"b/src/caf\\303\\251.ts"';
    expect(fileSection(raw, quoted)).toContain('+two');
    expect(linesInDiff(raw, quoted, 2, 2)).toBe(true);
    expect(normalizeDiffPath(quoted)).toBe('src/café.ts');
    expect(normalizeDiffPath('src/a.ts')).toBe('src/a.ts');
  });
});

describe('rawFromPrFiles', () => {
  it('builds the same raw text the review diff-loader parses, skipping files without a patch', () => {
    const raw = rawFromPrFiles([
      { path: 'src/a.ts', patch: '@@ -1,2 +1,3 @@\n one\n+two\n three' },
      { path: 'bin.png', patch: null },
    ]);
    expect(diffPaths(raw)).toEqual(['src/a.ts']);
    expect(parseUnifiedDiff(raw).files[0]?.hunks[0]?.newLineNumbers).toEqual([1, 2, 3]);
  });
});

describe('linesInDiff', () => {
  it('is true when the range overlaps a hunk of that file', () => {
    expect(linesInDiff(RAW, 'src/a.ts', 2, 2)).toBe(true);
    expect(linesInDiff(RAW, 'src/a.ts', 3, 9)).toBe(true);
  });
  it('is false outside every hunk or for another file', () => {
    expect(linesInDiff(RAW, 'src/a.ts', 40, 41)).toBe(false);
    expect(linesInDiff(RAW, 'src/b.ts', 1, 3)).toBe(false);
    expect(linesInDiff(RAW, 'nope.ts', 1, 3)).toBe(false);
  });
  it('counts an added "+++ " line inside a hunk as content, not a file header', () => {
    const raw = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,1 +1,2 @@',
      ' one',
      '++++ note',
      'diff --git a/src/b.ts b/src/b.ts',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -1,1 +1,1 @@',
      '+++ not-a-file',
    ].join('\n');
    expect(linesInDiff(raw, 'src/b.ts', 1, 1)).toBe(true);
    expect(linesInDiff(raw, 'src/a.ts', 2, 2)).toBe(true);
    expect(linesInDiff(raw, 'src/a.ts', 3, 3)).toBe(false);
    expect(linesInDiff(raw, 'not-a-file', 1, 1)).toBe(false);
  });
});

describe('caseNameFromTitle', () => {
  it('kebab-cases the title', () => {
    expect(caseNameFromTitle('SQL injection in `getUser()`!', [])).toBe('sql-injection-in-getuser');
  });
  it('numbers a name that is taken', () => {
    expect(caseNameFromTitle('Null deref', ['null-deref'])).toBe('null-deref-2');
    expect(caseNameFromTitle('Null deref', ['null-deref', 'null-deref-2'])).toBe('null-deref-3');
  });
  it('never returns an empty name and stays well under the 200-char limit', () => {
    expect(caseNameFromTitle('!!!', [])).toBe('case');
    expect(caseNameFromTitle('word '.repeat(100), []).length).toBeLessThanOrEqual(80);
  });
});

describe('deriveKind / diffByteSize', () => {
  it('derives the kind from the expectations', () => {
    expect(deriveKind([{ kind: 'must_find' }])).toBe('must_find');
    expect(deriveKind([{ kind: 'must_not_flag' }])).toBe('must_not_flag');
    expect(deriveKind([{ kind: 'must_find' }, { kind: 'must_not_flag' }])).toBe('mixed');
  });
  it('measures bytes, not characters', () => {
    expect(diffByteSize('abc')).toBe(3);
    expect(diffByteSize('é')).toBe(2);
  });
});

describe('stored expectations', () => {
  const ok = { kind: 'must_find', file: 'a.ts', start_line: 1, end_line: 2 };
  it('reads a valid array', () => {
    expect(parseExpectations({ expectedOutput: [ok] })).toEqual([ok]);
  });
  it('is null — never an empty list — for an unreadable or empty value', () => {
    expect(parseExpectations({ expectedOutput: [{ kind: 'nope', file: 'a.ts' }] })).toBeNull();
    expect(parseExpectations({ expectedOutput: 'junk' })).toBeNull();
    expect(parseExpectations({ expectedOutput: [] })).toBeNull();
    expect(parseExpectations({ expectedOutput: null })).toBeNull();
  });
});

describe('findingExpectation', () => {
  const finding = { file: 'a.ts', startLine: 3, endLine: 4, severity: 'CRITICAL', category: 'security', title: 'T' };
  it('builds the expectation of a valid finding', () => {
    expect(findingExpectation('must_find', finding)).toEqual({
      kind: 'must_find',
      file: 'a.ts',
      start_line: 3,
      end_line: 4,
      severity: 'CRITICAL',
      category: 'security',
      title: 'T',
    });
  });
  it('stores a git-quoted finding file unquoted', () => {
    const quoted = { ...finding, file: '"b/src/caf\\303\\251.ts"' };
    expect(findingExpectation('must_find', quoted)?.file).toBe('src/café.ts');
  });
  it('is null when the severity, category or lines do not fit the contract', () => {
    expect(findingExpectation('must_find', { ...finding, severity: 'MEH' })).toBeNull();
    expect(findingExpectation('must_not_flag', { ...finding, category: 'vibes' })).toBeNull();
    expect(findingExpectation('must_find', { ...finding, startLine: 9, endLine: 2 })).toBeNull();
  });
});

describe('prompt parity with reviews', () => {
  it('formats a skill block exactly as the review does', () => {
    for (const skill of [
      { name: 'sec', description: ' Checks auth ', body: '\nBody text\n' },
      { name: 'plain', description: '   ', body: 'Only body' },
    ]) {
      expect(formatSkillBlock(skill)).toBe(reviewSkillBlock(skill));
    }
  });
  it('keeps the review task rules, without the PR number and author', () => {
    const review = taskLine({ number: 7, title: 'Fix it', author: 'bob' } as never);
    const tail = (s: string) => s.slice(s.indexOf('Report only'));
    expect(tail(evalTaskLine('Fix it'))).toBe(tail(review));
    expect(evalTaskLine('Fix it')).toContain('"Fix it"');
    expect(evalTaskLine(null).startsWith('Review pull request. ')).toBe(true);
  });
});
