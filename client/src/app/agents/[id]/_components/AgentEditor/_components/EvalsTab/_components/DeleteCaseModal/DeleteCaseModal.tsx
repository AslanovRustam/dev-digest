/* DeleteCaseModal — confirm before an eval case is removed (AC-15, AC-17). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { s } from "./styles";

export function DeleteCaseModal({
  name,
  pending,
  failed,
  onConfirm,
  onCancel,
}: {
  name: string;
  pending: boolean;
  failed: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("eval");
  return (
    <Modal
      width={440}
      title={t("evalsTab.deleteTitle")}
      onClose={onCancel}
      footer={
        <div style={s.footer}>
          <Button kind="secondary" onClick={onCancel} disabled={pending}>
            {t("evalsTab.deleteCancel")}
          </Button>
          <Button kind="danger" icon="Trash" loading={pending} onClick={onConfirm}>
            {t("evalsTab.deleteConfirm")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <p style={s.text}>{t("evalsTab.deleteBody", { name })}</p>
        {failed && (
          <p role="alert" style={s.error}>
            {t("evalsTab.deleteError")}
          </p>
        )}
      </div>
    </Modal>
  );
}
