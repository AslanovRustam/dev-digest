import { AgentEvalPage } from "./_components/AgentEvalPage";

/* Route: /eval/agents/:agentId (one agent's eval runs, L06). Thin route entry — the
   agent id is read with useParams() inside the client view. */
export default function EvalAgentPage() {
  return <AgentEvalPage />;
}
