import type { SessionDetail, World } from "../../../shared/types";
import { EmptyState, ErrorState, Loading, Properties, SectionTitle } from "../../components/ui";
import { useApi } from "../../lib/api";
import { Link } from "../../lib/router";

export function Inventory({ session }: { session: SessionDetail }) {
  const { data: world, error, reload } = useApi<World>(`/api/sessions/${encodeURIComponent(session.id)}/world`);
  const carried = session.state.inventory;

  const byPlace = new Map<string, { name: string; id: string | null; items: World["items"] }>();
  for (const item of world?.items ?? []) {
    const key = item.location_id ?? item.location ?? "";
    const entry = byPlace.get(key) ?? { name: item.location ?? "Nowhere in particular", id: item.location_id, items: [] };
    entry.items.push(item);
    byPlace.set(key, entry);
  }

  return (
    <div className="stack">
      <section aria-label="Carried">
        <SectionTitle icon="pack">Carried</SectionTitle>
        {carried.length === 0 ? (
          <EmptyState icon="pack" title="Empty-handed">
            Nothing carried yet. Items show up when the narrator calls <code>manage_inventory</code>.
          </EmptyState>
        ) : (
          <ul className="item-list">
            {carried.map((item) => (
              <li key={item.id} className={`item${item.properties.equipped ? " is-equipped" : ""}`}>
                <div className="item__head">
                  <h3>{item.name}</h3>
                  {item.quantity !== 1 && <span className="item__qty num">&times;{item.quantity}</span>}
                </div>
                {item.description && item.description !== "Added to inventory" && (
                  <p className="item__desc">{item.description}</p>
                )}
                <Properties data={item.properties} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="In the world">
        <SectionTitle icon="map">In the world</SectionTitle>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : !world ? (
          <Loading />
        ) : byPlace.size === 0 ? (
          <p className="muted">No items have been placed in the world.</p>
        ) : (
          <div className="stack stack--sm">
            {[...byPlace.values()].map((place) => (
              <div key={place.name} className="place-group">
                <h3 className="place-group__title">
                  {place.id ? (
                    <Link to={`/sessions/${session.id}/map?loc=${encodeURIComponent(place.id)}`}>{place.name}</Link>
                  ) : (
                    place.name
                  )}
                </h3>
                <ul className="item-list">
                  {place.items.map((item) => (
                    <li key={item.id} className="item">
                      <div className="item__head">
                        <h4>{item.name}</h4>
                      </div>
                      <p className="item__desc">{item.description}</p>
                      <Properties data={item.properties} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
