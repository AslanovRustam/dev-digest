import type { CSSProperties } from "react";

/** Co-located styles for CaseRow. */
export const s = {
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 16px",
    borderRadius: 10,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  main: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  name: { fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  sub: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
    marginTop: 4,
    fontSize: 12.5,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  badge: { fontSize: 11, textTransform: "uppercase" } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 2, flexShrink: 0 } satisfies CSSProperties,
  iconLink: {
    width: 30,
    height: 30,
    display: "grid",
    placeItems: "center",
    borderRadius: 7,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
} as const;
