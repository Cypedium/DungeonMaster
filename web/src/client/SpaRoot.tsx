'use client';

import { App } from './App';
import { SettingsProvider } from './context/SettingsContext';

/** Root of the client-side app, previously mounted by the Vite entry point. */
export function SpaRoot() {
  return (
    <SettingsProvider>
      <App />
    </SettingsProvider>
  );
}
