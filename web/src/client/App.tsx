import { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { useSettings } from './context/SettingsContext';
import { useRoute, type Route } from './router';
import { HomePage } from './pages/HomePage';
import { GeneratorPage } from './pages/GeneratorPage';
import { GenerationPage } from './pages/GenerationPage';
import { AdventureOverviewPage } from './pages/AdventureOverviewPage';
import { PartyPage } from './pages/PartyPage';
import { PlayPage } from './pages/PlayPage';
import { StorySoFarPage } from './pages/StorySoFarPage';
import { SettingsPage } from './pages/SettingsPage';
import { LoginPage } from './pages/LoginPage';
import { UNAUTHORIZED_EVENT } from './services';
import { sv } from './i18n/sv';

function renderRoute(route: Route) {
  // Keys force a fresh page instance when the route parameter changes.
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'generator':
      return <GeneratorPage />;
    case 'generation':
      return <GenerationPage key={route.jobId} jobId={route.jobId} />;
    case 'adventure':
      return <AdventureOverviewPage key={route.id} id={route.id} />;
    case 'party':
      return <PartyPage key={route.id} id={route.id} />;
    case 'play':
      return <PlayPage key={route.id} id={route.id} />;
    case 'story':
      return <StorySoFarPage key={route.id} id={route.id} />;
    case 'settings':
      return <SettingsPage />;
    case 'notFound':
      return <div className="page">{sv.app.notFound}</div>;
  }
}

/** True once the server has answered UNAUTHORIZED (http mode only); the login page then replaces the route. */
function useLoginRequired(): boolean {
  const [required, setRequired] = useState(false);
  useEffect(() => {
    const onUnauthorized = () => setRequired(true);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);
  return required;
}

export function App() {
  const route = useRoute();
  const { textSize, readingMode } = useSettings();
  const loginRequired = useLoginRequired();

  return (
    <div className={`app text-${textSize} ${readingMode ? 'reading-mode' : ''}`}>
      <Header />
      <main className="main">{loginRequired ? <LoginPage /> : renderRoute(route)}</main>
    </div>
  );
}
