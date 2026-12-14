import { Layout } from "./components/Layout";
import { EmptyState } from "./components/ui";
import { useTitle } from "./lib/hooks";
import { LiveProvider } from "./lib/live";
import { Link, matchPath, usePath } from "./lib/router";
import { AdventurePage, AdventuresPage } from "./pages/AdventuresPage";
import { SessionsPage } from "./pages/SessionsPage";
import { SessionPage } from "./pages/session/SessionPage";

function NotFound() {
  useTitle("Not found");
  return (
    <div className="page">
      <EmptyState icon="compass" title="You wander off the map" action={<Link className="btn" to="/">Back to sessions</Link>}>
        There is no page at this address.
      </EmptyState>
    </div>
  );
}

function Routes() {
  const path = usePath();
  if (path === "/") return <SessionsPage />;
  if (path === "/adventures") return <AdventuresPage />;
  const adventure = matchPath("/adventures/:id", path);
  if (adventure) return <AdventurePage key={adventure.id} id={adventure.id!} />;
  const session = path.match(/^\/sessions\/([^/]+)(\/.*)?$/);
  if (session) return <SessionPage key={session[1]} id={decodeURIComponent(session[1]!)} />;
  return <NotFound />;
}

export function App() {
  return (
    <LiveProvider>
      <Layout>
        <Routes />
      </Layout>
    </LiveProvider>
  );
}
