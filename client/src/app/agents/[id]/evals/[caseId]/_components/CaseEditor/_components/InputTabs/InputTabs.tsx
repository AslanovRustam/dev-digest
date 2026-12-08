/* InputTabs — the case's input: Diff and PR meta are editable, Files lists the paths
   found in the diff, read-only (AC-16). Everything is shown as plain text (AC-45). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, Tabs, TextInput } from "@devdigest/ui";
import { diffFiles, type CaseDraft } from "../../helpers";
import { s } from "./styles";

type TabKey = "diff" | "meta" | "files";

export function InputTabs({
  draft,
  onChange,
}: {
  draft: Pick<CaseDraft, "inputDiff" | "prTitle" | "prBody">;
  onChange: (patch: Partial<CaseDraft>) => void;
}) {
  const t = useTranslations("eval");
  const [tab, setTab] = React.useState<TabKey>("diff");
  const files = React.useMemo(() => diffFiles(draft.inputDiff), [draft.inputDiff]);

  return (
    <div>
      <Tabs
        pad="0"
        value={tab}
        onChange={(k) => setTab(k as TabKey)}
        tabs={[
          { key: "diff", label: t("caseEditor.tabs.diff") },
          { key: "files", label: t("caseEditor.tabs.files"), count: files.length },
          { key: "meta", label: t("caseEditor.tabs.prMeta") },
        ]}
      />
      <div style={s.panel}>
        {tab === "diff" && (
          <textarea
            className="mono"
            aria-label={t("caseEditor.diffLabel")}
            value={draft.inputDiff}
            placeholder={t("caseEditor.diffPlaceholder")}
            spellCheck={false}
            onChange={(e) => onChange({ inputDiff: e.target.value })}
            style={s.diff}
          />
        )}
        {tab === "meta" && (
          <>
            <FormField label={t("caseEditor.titleLabel")}>
              <TextInput
                aria-label={t("caseEditor.titleLabel")}
                value={draft.prTitle}
                placeholder={t("caseEditor.titlePlaceholder")}
                onChange={(v) => onChange({ prTitle: v })}
              />
            </FormField>
            <FormField label={t("caseEditor.bodyLabel")}>
              <textarea
                aria-label={t("caseEditor.bodyLabel")}
                value={draft.prBody}
                rows={8}
                placeholder={t("caseEditor.bodyPlaceholder")}
                onChange={(e) => onChange({ prBody: e.target.value })}
                style={s.body}
              />
            </FormField>
          </>
        )}
        {tab === "files" &&
          (files.length === 0 ? (
            <p style={s.empty}>{t("caseEditor.filesEmpty")}</p>
          ) : (
            <ul style={s.files} aria-label={t("caseEditor.tabs.files")}>
              {files.map((f) => (
                <li key={f} className="mono" style={s.file}>
                  {f}
                </li>
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}
