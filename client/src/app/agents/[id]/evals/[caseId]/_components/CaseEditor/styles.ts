import type { CSSProperties } from "react";

/** Co-located styles for CaseEditor. */
export const s = {
  card: {
    display: "flex",
    flexDirection: "column",
    maxWidth: 1180,
    margin: "0 auto",
    border: "1px solid var(--border)",
    borderRadius: 12,
    background: "var(--bg-surface)",
    overflow: "hidden",
  } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    padding: "20px 28px 16px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  headerText: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  title: { margin: 0, fontSize: 20, fontWeight: 700, overflowWrap: "anywhere" } satisfies CSSProperties,
  subtitle: { margin: "4px 0 0", fontSize: 14, color: "var(--text-secondary)" } satisfies CSSProperties,
  columns: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
    minHeight: 460,
  } satisfies CSSProperties,
  left: { padding: "24px 28px", borderRight: "1px solid var(--border)", minWidth: 0 } satisfies CSSProperties,
  right: {
    padding: "24px 28px",
    display: "flex",
    flexDirection: "column",
    gap: 14,
    minWidth: 0,
  } satisfies CSSProperties,
  inputLabel: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 } satisfies CSSProperties,
  footer: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "14px 28px",
    borderTop: "1px solid var(--border)",
  } satisfies CSSProperties,
  runOnSave: {
    display: "inline-flex",
    alignItems: "center",
    gap: 10,
    fontSize: 14,
    color: "var(--text-secondary)",
    marginRight: "auto",
  } satisfies CSSProperties,
  errors: { display: "flex", flexDirection: "column", gap: 4, padding: "0 28px 12px" } satisfies CSSProperties,
  error: { margin: 0, fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 16, padding: 28 } satisfies CSSProperties,
} as const;
