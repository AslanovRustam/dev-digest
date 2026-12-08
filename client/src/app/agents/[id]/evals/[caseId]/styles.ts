import type { CSSProperties } from "react";

/** Co-located styles for the eval case page. */
export const s = {
  page: { padding: 28 } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 16, maxWidth: 1180, margin: "0 auto" } satisfies CSSProperties,
  notFound: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 10,
    padding: "80px 24px",
    textAlign: "center",
  } satisfies CSSProperties,
  notFoundTitle: { margin: 0, fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  notFoundBody: { margin: 0, fontSize: 14, color: "var(--text-secondary)" } satisfies CSSProperties,
  backLink: { fontSize: 14, color: "var(--accent)" } satisfies CSSProperties,
} as const;
