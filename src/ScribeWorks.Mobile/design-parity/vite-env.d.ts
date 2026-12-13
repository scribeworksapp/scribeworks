/// <reference types="vite/client" />

interface Window {
  // Set by main.tsx: draws the scenario a query names ("screen=...&live=...") without a page load.
  showScreen(search: string): Promise<void>;
}
