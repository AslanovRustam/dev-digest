/* AgentEditor — the agent editor's tab shell: Config (model + system prompt),
   Skills (L02), Context (L05) and Evals (L06). Later lessons add Stats/CI. Tab
   state lives in ?tab=. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ConfigTab } from "./_components/ConfigTab";
import { ContextTab } from "./_components/ContextTab";
import { EvalsTab } from "./_components/EvalsTab";
import { SkillsTab } from "./_components/SkillsTab";
import { TABS } from "./constants";
import { s } from "./styles";

export function AgentEditor({ agent, tab, onTab }: { agent: Agent; tab: string; onTab: (t: string) => void }) {
  const t = useTranslations("agents");
  const tEval = useTranslations("eval");
  const tabs = TABS.map((tb) => ({
    key: tb.key,
    label: tb.ns === "eval" ? tEval(tb.labelKey) : t(tb.labelKey),
    icon: tb.icon,
  }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "skills" && <SkillsTab agentId={agent.id} />}
        {tab === "context" && <ContextTab agentId={agent.id} />}
        {tab === "evals" && <EvalsTab agentId={agent.id} />}
        {tab !== "skills" && tab !== "context" && tab !== "evals" && <ConfigTab agent={agent} />}
      </div>
    </div>
  );
}
