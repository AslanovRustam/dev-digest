import type { IconName } from "@devdigest/ui";

/** Editor tab descriptor. `labelKey` resolves under `ns` (default: the `agents` namespace). */
export interface EditorTab {
  key: string;
  labelKey: string;
  icon: IconName;
  /** Namespace of `labelKey` when it is not `agents` (the Evals tab reads the `eval` namespace). */
  ns?: "eval";
}

/** Editor tabs. L02 adds Skills, L05 Context, L06 Evals; later lessons add Stats/CI. */
export const TABS: readonly EditorTab[] = [
  { key: "config", labelKey: "editor.tabs.config", icon: "Settings" },
  { key: "skills", labelKey: "editor.tabs.skills", icon: "Sparkles" },
  { key: "context", labelKey: "editor.tabs.context", icon: "FileText" },
  { key: "evals", labelKey: "evalsTab.tabLabel", icon: "FlaskConical", ns: "eval" },
];

/** Tab keys accepted from `?tab=`; anything else falls back to the first. */
export const TAB_KEYS: readonly string[] = TABS.map((tb) => tb.key);
