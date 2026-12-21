import { ClientApp } from './ClientApp';

// The UI is a client-side SPA with a hash router (#/new, #/playthroughs/:id/play, ...),
// so every screen is served from this single route.
export default function HomeRoute() {
  return <ClientApp />;
}
