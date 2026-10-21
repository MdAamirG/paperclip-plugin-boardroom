import { Spinner } from "@paperclipai/plugin-sdk/ui";
import type { AgentCost, RoomCostsResponse } from "../../api/types.js";
import { useBoardroomClient } from "../api.js";
import { ErrorNotice } from "../components/ErrorNotice.js";
import { capState, formatCents, formatOutcomes, formatSpend, formatTokens, formatTokensShort, type CapState } from "../cost-format.js";
import { useAsyncResource } from "../hooks.js";
import { shortId } from "../format.js";
import { RegionFrame, type RegionProps } from "./frame.js";

const CAP_TEXT: Record<CapState, string | null> = {
  ok: null,
  warning: "Warning: 80% or more of the turn cap is used. Rounds stop at the cap.",
  reached: "Cap reached: a new Round needs a higher turn cap.",
};

/** The cost strip: total spend, tokens, runs and Turns used against the cap, then the per-agent panel. Refetches on `room.changed`. */
export function CostStripRegion({ companyId, detail, refreshKey }: RegionProps) {
  const roomId = detail.room.id;
  const client = useBoardroomClient(companyId);
  const costs = useAsyncResource(() => client.getCosts(roomId), [client, roomId], refreshKey);
  return (
    <RegionFrame region="cost" title="Cost">
      {costs.loading ? (
        <p className="br-row" aria-live="polite">
          <Spinner size="sm" label="Loading cost" />
          <span className="br-muted">Loading cost…</span>
        </p>
      ) : costs.data ? (
        <>
          {costs.error ? <ErrorNotice title="Could not refresh the cost" error={costs.error} onRetry={costs.reload} /> : null}
          <CostStrip costs={costs.data} />
          <AgentCostPanel agents={costs.data.agents} />
        </>
      ) : (
        <ErrorNotice title="Could not load the cost" error={costs.error ?? new Error("The cost did not load.")} onRetry={costs.reload} />
      )}
    </RegionFrame>
  );
}

function CostStrip({ costs }: { costs: RoomCostsResponse }) {
  const state = capState(costs.turnsUsed, costs.maxTotalTurns);
  const message = CAP_TEXT[state];
  return (
    <div className="br-stack" data-testid="cost-strip" data-cap-state={state}>
      <dl className="br-meta">
        <dt>Spend</dt>
        <dd data-cost-field="spend">{formatSpend(costs.costCents, costs.subscriptionBilled)}</dd>
        <dt>Tokens</dt>
        <dd data-cost-field="tokens">{formatTokens(costs)}</dd>
        <dt>Runs</dt>
        <dd data-cost-field="runs">{costs.runCount}</dd>
        <dt>Turns used</dt>
        <dd data-cost-field="turns">
          {costs.turnsUsed} / {costs.maxTotalTurns}
        </dd>
      </dl>
      {message ? (
        <p className={state === "reached" ? "br-notice br-notice-error" : "br-notice br-notice-warn"} role="status" data-testid="cap-notice">
          {message}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The per-agent panel. It sits in the narrow side column, so it has two columns: the agent (name
 * cut short with the full name as a tooltip, then short token counts and the Turns it took) and
 * the spend, right aligned.
 */
function AgentCostPanel({ agents }: { agents: AgentCost[] }) {
  if (agents.length === 0) return <p className="br-muted">No Turns have run in this Room yet.</p>;
  return (
    <table className="br-table br-cost-table" aria-label="Cost per agent">
      <thead>
        <tr>
          <th scope="col">Agent</th>
          <th scope="col" className="br-num br-cost-spend">
            Spend
          </th>
        </tr>
      </thead>
      <tbody>
        {agents.map((agent) => {
          const name = agent.agentName ?? `Removed agent (${shortId(agent.agentId)})`;
          const zeroSubscription = agent.subscriptionBilled && agent.costCents === 0;
          return (
            <tr key={agent.agentId} data-agent-id={agent.agentId} data-active-participant={agent.isActiveParticipant ? "true" : "false"}>
              <td>
                <span className="br-truncate" title={agent.isActiveParticipant ? name : `${name} (no longer in this Room)`}>
                  {name}
                </span>
                {agent.isActiveParticipant ? null : <span className="br-cost-line br-muted br-small">No longer in this Room</span>}
                <span className="br-cost-line br-muted br-small" data-cost-field="tokens" title={formatTokens(agent)}>
                  {formatTokensShort(agent)}
                </span>
                <span className="br-cost-line br-muted br-small" data-cost-field="outcomes">
                  {formatOutcomes(agent.outcomes)}
                </span>
              </td>
              <td className="br-num" data-cost-field="spend">
                {zeroSubscription ? (
                  <>
                    $0 <span className="br-cost-line br-muted br-small">(subscription)</span>
                  </>
                ) : (
                  formatCents(agent.costCents)
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
