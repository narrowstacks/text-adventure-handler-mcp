import { type KeyboardEvent, useMemo } from "react";
import type { GraphNode, World } from "../../../shared/types";
import { Icon } from "../../components/Icon";
import { Chip, EmptyState, ErrorState, Loading, Properties, SectionTitle } from "../../components/ui";
import { useApi } from "../../lib/api";
import { layoutGraph } from "../../lib/layout";
import { Link, useSearch } from "../../lib/router";

const W = 640;
const H = 440;

function Graph({
  world,
  selected,
  onSelect,
}: {
  world: World;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const { nodes, edges } = world.graph;
  const pos = useMemo(() => layoutGraph(nodes.map((n) => n.id), edges, W, H), [nodes, edges]);

  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(id);
    }
  };

  const linkedToSelected = new Set(
    edges.filter(([a, b]) => a === selected || b === selected).flatMap(([a, b]) => [a, b]),
  );

  return (
    <svg className="graph" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Map of known places">
      <g className="graph__edges">
        {edges.map(([a, b]) => {
          const p = pos[a];
          const q = pos[b];
          if (!p || !q) return null;
          const lit = selected !== null && (a === selected || b === selected);
          return (
            <line key={`${a}|${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={lit ? "is-lit" : undefined} />
          );
        })}
      </g>
      {nodes.map((n: GraphNode) => {
        const p = pos[n.id];
        if (!p) return null;
        const cls = [
          "graph__node",
          n.here && "is-here",
          n.id === selected && "is-selected",
          !n.known && "is-unknown",
          selected && !linkedToSelected.has(n.id) && n.id !== selected && "is-dim",
        ]
          .filter(Boolean)
          .join(" ");
        const extra = [n.here && "you are here", n.npcs && `${n.npcs} people`, n.items && `${n.items} items`]
          .filter(Boolean)
          .join(", ");
        return (
          <g
            key={n.id}
            className={cls}
            transform={`translate(${p.x} ${p.y})`}
            role="button"
            tabIndex={0}
            aria-pressed={n.id === selected}
            aria-label={`${n.name}${extra ? `, ${extra}` : ""}`}
            onClick={() => onSelect(n.id)}
            onKeyDown={(e) => onKey(e, n.id)}
          >
            <circle r={22} className="graph__hit" />
            {n.here && <circle r={17} className="graph__halo" />}
            <circle r={n.here ? 10 : 8} className="graph__dot" />
            {n.npcs > 0 && (
              <g transform="translate(10 -12)" className="graph__badge">
                <circle r={8} />
                <text dy="0.35em">{n.npcs}</text>
              </g>
            )}
            <text className="graph__label" y={30}>
              {n.name}
            </text>
            {n.here && (
              <text className="graph__here" y={-22}>
                You are here
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function MapView({ sessionId }: { sessionId: string }) {
  const { data: world, error, reload } = useApi<World>(`/api/sessions/${encodeURIComponent(sessionId)}/world`);
  const [params, setParams] = useSearch();

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!world) return <Loading label="Drawing the map" />;
  if (world.graph.nodes.length === 0) {
    return (
      <EmptyState icon="map" title="Uncharted">
        Places appear when the narrator calls <code>manage_location</code>.
      </EmptyState>
    );
  }

  const nodeIds = new Set(world.graph.nodes.map((n) => n.id));
  const requested = params.get("loc");
  const selected = requested && nodeIds.has(requested) ? requested : world.player_location_id;
  const node = world.graph.nodes.find((n) => n.id === selected) ?? null;
  const location = world.locations.find((l) => l.id === selected) ?? null;
  const people = world.characters.filter((c) =>
    c.location_id ? c.location_id === selected : `ref:${c.location.toLowerCase().trim()}` === selected,
  );
  const items = world.items.filter((i) => i.location_id === selected);
  const neighbours = world.graph.edges
    .filter(([a, b]) => a === selected || b === selected)
    .map(([a, b]) => world.graph.nodes.find((n) => n.id === (a === selected ? b : a)))
    .filter((n): n is GraphNode => Boolean(n));

  const select = (id: string) => setParams({ loc: id === world.player_location_id ? null : id });

  return (
    <div className="map-layout">
      <div className="card map-canvas">
        <Graph world={world} selected={selected} onSelect={select} />
        <p className="map-legend small muted">
          <span className="legend-dot legend-dot--here" /> You
          <span className="legend-dot" /> Known place
          <span className="legend-dot legend-dot--unknown" /> Mentioned, never visited
        </p>
      </div>

      {node && (
        <section className="card place" aria-live="polite" aria-label={`Details for ${node.name}`}>
          <header className="place__head">
            <h2>{node.name}</h2>
            {node.here && <Chip tone="accent">You are here</Chip>}
            {!node.known && <Chip>Not yet described</Chip>}
          </header>
          {location?.description && <p className="prose">{location.description}</p>}
          {location && <Properties data={location.properties} />}

          {people.length > 0 && (
            <>
              <SectionTitle icon="users">People here</SectionTitle>
              <ul className="link-list">
                {people.map((c) => (
                  <li key={c.id}>
                    <Link to={`/sessions/${sessionId}/people/${encodeURIComponent(c.id)}`}>{c.name}</Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {items.length > 0 && (
            <>
              <SectionTitle icon="pack">Items here</SectionTitle>
              <ul className="link-list">
                {items.map((i) => (
                  <li key={i.id}>{i.name}</li>
                ))}
              </ul>
            </>
          )}
          {neighbours.length > 0 && (
            <>
              <SectionTitle icon="compass">Leads to</SectionTitle>
              <ul className="chip-buttons">
                {neighbours.map((n) => (
                  <li key={n.id}>
                    <button type="button" className="chip-btn" onClick={() => select(n.id)}>
                      {n.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="map-index" aria-label="All places">
        <SectionTitle icon="map">All places</SectionTitle>
        <ul className="chip-buttons">
          {world.graph.nodes.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className="chip-btn"
                aria-pressed={n.id === selected}
                onClick={() => select(n.id)}
              >
                {n.here && <Icon name="pin" size={13} />}
                {n.name}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
