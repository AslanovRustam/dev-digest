/* Pure helpers for the runs table. */
import type { EvalSetRun } from "@devdigest/shared";

/** "security v3, tests v1" — the skill versions a run was made with; "" when none. */
export function skillSummary(skills: EvalSetRun["skill_versions"]): string {
  return skills.map((s) => `${s.name} v${s.version}`).join(", ");
}
