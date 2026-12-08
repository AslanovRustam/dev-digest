import type { CSSProperties } from "react";

/** Co-located styles for EvalsTab. */
export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 16, maxWidth: 1000 } satisfies CSSProperties,
  metricsHeader: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  dashboardLink: {
    marginLeft: "auto",
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  casesHeader: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  passing: { fontSize: 12, padding: "2px 10px" } satisfies CSSProperties,
  headerActions: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  newCase: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "7px 13px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
    background: "var(--accent)",
    color: "var(--accent-text)",
  } satisfies CSSProperties,
  notice: { margin: 0, fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  loadBanner: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--crit)",
    background: "var(--crit-bg)",
    color: "var(--crit)",
    fontSize: 13.5,
  } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  skeletonTiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 } satisfies CSSProperties,
} as const;
