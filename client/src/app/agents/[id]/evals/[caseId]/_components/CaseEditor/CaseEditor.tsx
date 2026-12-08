/* CaseEditor — create or edit one eval case of an agent (L06): name, the input
   (diff / files / PR meta) and the expected output as JSON. "Save" stores the case,
   "Run case" runs it in place (the result stays on this case, AC-17), "Run on save"
   runs it right after a successful save (AC-18). A new case moves to its own URL once
   it exists. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, FormField, IconBtn, TextInput, Toggle } from "@devdigest/ui";
import type { EvalCaseView } from "@devdigest/shared";
import { useCreateEvalCase, useRunEvalCase, useUpdateEvalCase } from "@/lib/hooks/evals";
import { ExpectedOutput } from "./_components/ExpectedOutput";
import { InputTabs } from "./_components/InputTabs";
import { LastRun } from "./_components/LastRun";
import {
  appendSkeleton,
  buildBody,
  draftFromCase,
  emptyDraft,
  isDirty,
  parseExpectations,
  requestErrorKey,
  resultView,
  runErrorKey,
  savedCasePath,
  type CaseDraft,
  type RunErrorKey,
} from "./helpers";
import { s } from "./styles";

export function CaseEditor({
  agentId,
  agentName,
  saved,
  initialRunError = null,
}: {
  agentId: string;
  agentName: string;
  /** The stored case; absent while creating a new one. */
  saved?: EvalCaseView;
  /** A run that failed right after the case was created, carried over the move to its URL. */
  initialRunError?: RunErrorKey | null;
}) {
  const t = useTranslations("eval");
  const router = useRouter();
  const [draft, setDraft] = React.useState<CaseDraft>(() => (saved ? draftFromCase(saved) : emptyDraft()));
  const [runOnSave, setRunOnSave] = React.useState(true);
  const create = useCreateEvalCase(agentId);
  const update = useUpdateEvalCase(saved?.id ?? "", agentId);
  const run = useRunEvalCase(agentId);
  const [carriedRunError, setCarriedRunError] = React.useState<RunErrorKey | null>(initialRunError);
  // The carried notice is now held in state: drop it from the URL, so a reload or Back does not
  // show a stale failure again (R-51).
  const savedId = saved?.id;
  React.useEffect(() => {
    if (initialRunError && savedId) router.replace(savedCasePath(agentId, savedId, null));
  }, [initialRunError, savedId, agentId, router]);

  const body = buildBody(draft);
  const valid = parseExpectations(draft.expected) !== null;
  const busy = create.isPending || update.isPending || run.isPending;
  const result = resultView(run.data, saved?.last_result);
  const backHref = `/agents/${agentId}?tab=evals`;
  const patch = (p: Partial<CaseDraft>) => setDraft((d) => ({ ...d, ...p }));
  const errorText = (err: unknown, fallback: "saveFailed" | "runFailed", target: "case" | "agent" = "case") => {
    const key = requestErrorKey(err, target);
    return key ? t(`caseEditor.errors.${key}`) : t(`caseEditor.${fallback}`);
  };
  const carriedText = (key: RunErrorKey) => (key === "runFailed" ? t("caseEditor.runFailed") : t(`caseEditor.errors.${key}`));

  // Save when the case is new or edited, then run it when asked. A new case moves to its own URL.
  const submit = async (forceRun: boolean) => {
    if (!body) return;
    create.reset();
    update.reset();
    run.reset();
    setCarriedRunError(null);
    let caseId = saved?.id;
    try {
      if (!saved) caseId = (await create.mutateAsync(body)).id;
      else if (isDirty(draft, saved)) await update.mutateAsync(body);
    } catch {
      return;
    }
    let failedRun: RunErrorKey | null = null;
    if (caseId && (forceRun || runOnSave)) {
      try {
        await run.mutateAsync(caseId);
      } catch (err) {
        // shown below; the case itself is saved. A new case remounts on its own URL, so carry it there.
        failedRun = runErrorKey(err);
      }
    }
    if (!saved && caseId) router.replace(savedCasePath(agentId, caseId, failedRun));
  };

  const saveError = create.error ?? update.error;

  return (
    <section style={s.card} aria-labelledby="case-editor-title">
      <header style={s.header}>
        <div style={s.headerText}>
          <h1 id="case-editor-title" style={s.title}>
            {saved ? t("caseEditor.caseTitle", { name: saved.name }) : t("caseEditor.newCase")}
          </h1>
          <p style={s.subtitle}>{t("caseEditor.subtitle", { agent: agentName })}</p>
        </div>
        <IconBtn icon="X" label={t("caseEditor.close")} onClick={() => router.push(backHref)} />
      </header>

      <div style={s.columns}>
        <div style={s.left}>
          <FormField label={t("caseEditor.nameLabel")} required>
            <TextInput
              mono
              aria-label={t("caseEditor.nameLabel")}
              value={draft.name}
              maxLength={200}
              placeholder={t("caseEditor.namePlaceholder")}
              onChange={(v) => patch({ name: v })}
            />
          </FormField>
          <div style={s.inputLabel}>{t("caseEditor.inputLabel")}</div>
          <InputTabs draft={draft} onChange={patch} />
        </div>
        <div style={s.right}>
          <ExpectedOutput
            value={draft.expected}
            valid={valid}
            onChange={(v) => patch({ expected: v })}
            onSkeleton={() => patch({ expected: appendSkeleton(draft.expected) })}
          />
          {result && <LastRun result={result} />}
        </div>
      </div>

      {(saveError || run.error || carriedRunError) && (
        <div style={s.errors} role="alert">
          {saveError && <p style={s.error}>{errorText(saveError, "saveFailed", create.error ? "agent" : "case")}</p>}
          {run.error && <p style={s.error}>{errorText(run.error, "runFailed")}</p>}
          {carriedRunError && <p style={s.error}>{carriedText(carriedRunError)}</p>}
        </div>
      )}

      <footer style={s.footer}>
        <label style={s.runOnSave}>
          <Toggle on={runOnSave} onChange={setRunOnSave} />
          {t("caseEditor.runOnSave")}
        </label>
        <Button kind="secondary" onClick={() => router.push(backHref)}>
          {t("caseEditor.cancel")}
        </Button>
        <Button
          kind="secondary"
          icon="Play"
          disabled={!body || busy}
          loading={run.isPending}
          onClick={() => void submit(true)}
        >
          {run.isPending ? t("caseEditor.running") : t("caseEditor.runCase")}
        </Button>
        <Button
          kind="primary"
          icon="Check"
          disabled={!body || busy}
          loading={create.isPending || update.isPending}
          onClick={() => void submit(false)}
        >
          {create.isPending || update.isPending ? t("caseEditor.saving") : t("caseEditor.save")}
        </Button>
      </footer>
    </section>
  );
}
