/**
 * Render one skill as the prompt block the reviewing agent receives:
 *
 *   ### Skill: <name>
 *   _<description>_      (line omitted when the description is blank)
 *   <body, trimmed>
 *
 * Pure and shared: a real review (`reviews`) and an eval run (`evals`) must hand the
 * model the same text, so there is exactly one copy.
 */
export function formatSkillBlock(skill: { name: string; description: string; body: string }): string {
  const lines = [`### Skill: ${skill.name}`];
  const description = skill.description.trim();
  if (description) lines.push(`_${description}_`);
  lines.push(skill.body.trim());
  return lines.join('\n');
}
