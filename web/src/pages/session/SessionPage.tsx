import type { SessionDetail } from "../../../shared/types";
import { Icon, type IconName } from "../../components/Icon";
import { ErrorState, Loading } from "../../components/ui";
import { ApiError, useApi } from "../../lib/api";
import { useTitle } from "../../lib/hooks";
import { Link, matchPath, usePath } from "../../lib/router";
import { Factions } from "./Factions";
import { Inventory } from "./Inventory";
import { Journal } from "./Journal";
import { MapView } from "./MapView";
import { People, Person } from "./People";
import { PlayerSheet } from "./PlayerSheet";
import { Quests } from "./Quests";

interface Tab {
  slug: string;
  label: string;
  icon: IconName;
  count?: (s: SessionDetail) => number | null;
  hidden?: (s: SessionDetail) => boolean;
}

const TABS: Tab[] = [
  { slug: "", label: "Journal", icon: "book", count: (s) => s.counts.actions + s.counts.summaries },
  {
    slug: "quests",
    label: "Quests",
    icon: "scroll",
    count: (s) => s.state.quests.filter((q) => q.status === "active").length,
  },
  { slug: "inventory", label: "Inventory", icon: "pack", count: (s) => s.state.inventory.length },
  { slug: "map", label: "Map", icon: "map", count: (s) => s.counts.locations },
  { slug: "people", label: "People", icon: "users", count: (s) => s.counts.characters },
  {
    slug: "factions",
    label: "Factions",
    icon: "flag",
    count: (s) => s.counts.factions,
    hidden: (s) => s.counts.factions === 0 && !s.adventure.features.factions,
  },
];

export function SessionPage({ id }: { id: string }) {
  const path = usePath();
  const base = `/sessions/${id}`;
  const rest = path.slice(base.length).replace(/^\//, "");
  const tab = rest.split("/")[0] ?? "";
  const person = matchPath("/sessions/:id/people/:cid", path)?.cid;

  const { data: session, error, reload } = useApi<SessionDetail>(`/api/sessions/${encodeURIComponent(id)}`);
  const current = TABS.find((t) => t.slug === tab);
  useTitle(session ? `${session.character_name ?? session.adventure.title}${current?.slug ? `, ${current.label}` : ""}` : undefined);

  if (error) return <div className="page"><ErrorState error={error} onRetry={reload} /></div>;
  if (!session) return <div className="page"><Loading label="Opening the journal" /></div>;

  let body;
  if (person) body = <Person sessionId={id} characterId={person} />;
  else if (!current) body = <ErrorState error={new ApiError(404, "Not found")} />;
  else if (tab === "") body = <Journal session={session} />;
  else if (tab === "quests") body = <Quests quests={session.state.quests} />;
  else if (tab === "inventory") body = <Inventory session={session} />;
  else if (tab === "map") body = <MapView sessionId={id} />;
  else if (tab === "people") body = <People sessionId={id} />;
  else body = <Factions sessionId={id} />;

  return (
    <div className="page page--session">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">
          <Icon name="arrowLeft" size={14} /> Sessions
        </Link>
      </nav>
      <div className="session-layout">
        <PlayerSheet session={session} />
        <div className="session-main">
          <nav className="tabs" aria-label="Session sections">
            {TABS.filter((t) => !t.hidden?.(session)).map((t) => {
              const count = t.count?.(session);
              return (
                <Link
                  key={t.slug}
                  to={t.slug ? `${base}/${t.slug}` : base}
                  aria-current={t.slug === tab ? "page" : undefined}
                  className="tab"
                >
                  <Icon name={t.icon} size={16} />
                  {t.label}
                  {count ? <span className="tab__count">{count}</span> : null}
                </Link>
              );
            })}
          </nav>
          <div className="session-body">{body}</div>
        </div>
      </div>
    </div>
  );
}
