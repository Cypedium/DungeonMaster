import { useEffect, useState } from 'react';

// Minimal hash router: avoids a routing dependency for a handful of screens.

export type Route =
  | { name: 'home' }
  | { name: 'generator' }
  | { name: 'generation'; jobId: string }
  | { name: 'adventure'; id: string }
  | { name: 'party'; id: string }
  | { name: 'play'; id: string }
  | { name: 'story'; id: string }
  | { name: 'settings' }
  | { name: 'notFound' };

export const paths = {
  home: () => '#/',
  generator: () => '#/new',
  generation: (jobId: string) => `#/generation/${jobId}`,
  adventure: (id: string) => `#/adventures/${id}`,
  party: (id: string) => `#/playthroughs/${id}/party`,
  play: (id: string) => `#/playthroughs/${id}/play`,
  story: (id: string) => `#/playthroughs/${id}/story`,
  settings: () => '#/settings',
};

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [first, second, third] = parts;

  if (parts.length === 0) return { name: 'home' };
  if (first === 'new' && parts.length === 1) return { name: 'generator' };
  if (first === 'settings' && parts.length === 1) return { name: 'settings' };
  if (first === 'generation' && second && parts.length === 2) return { name: 'generation', jobId: second };
  if (first === 'adventures' && second && parts.length === 2) return { name: 'adventure', id: second };
  if (first === 'playthroughs' && second && parts.length === 3) {
    if (third === 'party') return { name: 'party', id: second };
    if (third === 'play') return { name: 'play', id: second };
    if (third === 'story') return { name: 'story', id: second };
  }
  return { name: 'notFound' };
}

export function navigate(hash: string): void {
  window.location.hash = hash;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return route;
}
