'use client';

import dynamic from 'next/dynamic';

// The SPA reads localStorage, sessionStorage and window.location on first render,
// so it is rendered in the browser only.
const SpaRoot = dynamic(() => import('@/client/SpaRoot').then((module) => module.SpaRoot), { ssr: false });

export function ClientApp() {
  return <SpaRoot />;
}
