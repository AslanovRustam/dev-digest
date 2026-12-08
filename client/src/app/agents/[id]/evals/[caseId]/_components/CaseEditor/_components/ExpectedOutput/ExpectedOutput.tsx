/* ExpectedOutput — the JSON list of expectations with a valid / invalid badge (AC-13)
   and the "Finding skeleton" button (AC-14). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import { EXPECTED_PLACEHOLDER } from "./constants";
import { s } from "./styles";

export function ExpectedOutput({
  value,
  valid,
  onChange,
  onSkeleton,
}: {
  value: string;
  valid: boolean;
  onChange: (v: string) => void;
  onSkeleton: () => void;
}) {
  const t = useTranslations("eval");
  const Mark = valid ? Icon.Check : Icon.AlertTriangle;
  return (
    <div style={s.wrap}>
      <div style={s.head}>
        <span style={s.label}>{t("caseEditor.expectedOutput")}</span>
        <span role="status" style={s.badge(valid)}>
          <Mark size={13} aria-hidden />
          {valid ? t("caseEditor.validJson") : t("caseEditor.invalidJson")}
        </span>
        <div style={s.skeleton}>
          <Button kind="secondary" size="sm" icon="Plus" onClick={onSkeleton}>
            {t("caseEditor.findingSkeleton")}
          </Button>
        </div>
      </div>
      <textarea
        className="mono"
        aria-label={t("caseEditor.expectedOutput")}
        aria-invalid={!valid}
        value={value}
        placeholder={EXPECTED_PLACEHOLDER}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        style={s.editor}
      />
    </div>
  );
}
