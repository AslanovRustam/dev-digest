import type { CSSProperties } from "react";

/** Co-located styles for EvalDashboard. */
export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 1180, margin: "0 auto" } satisfies CSSProperties,
  header: { display: "flex", alignItems: "flex-start", gap: 14, marginBottom: 22 } satisfies CSSProperties,
  headerText: { flex: 1 } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 } satisfies CSSProperties,
  subtitle: { fontSize: 14, color: "var(--text-secondary)", marginTop: 4 } satisfies CSSProperties,
  summary: { fontSize: 13, color: "var(--text-secondary)", margin: "0 0 14px" } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)", margin: "0 0 14px" } satisfies CSSProperties,
  loadBanner: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 14px",
    marginBottom: 14,
    borderRadius: 8,
    border: "1px solid var(--crit)",
    background: "var(--crit-bg)",
    color: "var(--crit)",
    fontSize: 13.5,
  } satisfies CSSProperties,
  section: { marginBottom: 28 } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  emptyLink: { fontSize: 14, color: "var(--accent)" } satisfies CSSProperties,
} as const;
