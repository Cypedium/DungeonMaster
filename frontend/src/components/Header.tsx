import { isMockMode } from '../services';
import { paths } from '../router';
import { sv } from '../i18n/sv';

export function Header() {
  return (
    <header className="app-header">
      <a className="brand" href={paths.home()}>
        <span className="brand-name">{sv.app.name}</span>
        <span className="brand-tagline">{sv.app.tagline}</span>
      </a>
      <nav className="app-nav" aria-label={sv.app.navLabel}>
        <a href={paths.home()}>{sv.app.nav.home}</a>
        <a href={paths.generator()}>{sv.app.nav.newAdventure}</a>
        <a href={paths.settings()}>{sv.app.nav.settings}</a>
        {isMockMode && <span className="badge badge-mock">{sv.app.mockBadge}</span>}
      </nav>
    </header>
  );
}
