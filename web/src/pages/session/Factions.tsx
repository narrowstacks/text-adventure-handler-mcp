import type { World } from "../../../shared/types";
import { Chip, EmptyState, ErrorState, Loading, Properties, Standing } from "../../components/ui";
import { useApi } from "../../lib/api";
import { signed } from "../../lib/format";

const LEVEL_TONE: Record<string, "success" | "danger" | "neutral"> = {
  Revered: "success",
  Honored: "success",
  Friendly: "success",
  Neutral: "neutral",
  Unfriendly: "danger",
  Hostile: "danger",
  Hated: "danger",
};

export function Factions({ sessionId }: { sessionId: string }) {
  const { data, error, reload } = useApi<World>(`/api/sessions/${encodeURIComponent(sessionId)}/world`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (data.factions.length === 0) {
    return (
      <EmptyState icon="flag" title="No factions yet">
        Factions appear when the narrator calls <code>manage_faction</code>.
      </EmptyState>
    );
  }
  return (
    <ul className="card-list">
      {data.factions.map((f) => (
        <li key={f.id} className="card faction">
          <header className="faction__head">
            <h3>{f.name}</h3>
            <Chip tone={LEVEL_TONE[f.level] ?? "neutral"}>{f.level}</Chip>
            <span className="faction__value num">{signed(f.reputation)}</span>
          </header>
          <Standing value={f.reputation} label={`Reputation with ${f.name}`} />
          <div className="standing__scale" aria-hidden="true">
            <span>Hated</span>
            <span>Neutral</span>
            <span>Revered</span>
          </div>
          <p className="faction__desc">{f.description}</p>
          <Properties data={f.properties} />
        </li>
      ))}
    </ul>
  );
}
