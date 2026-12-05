import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { TemplateEditorPage } from './TemplateEditorPage';

// Mounts the editor on its route with the network stubbed by C4's golden files. Each request is logged on
// window.calls as "METHOD path body". Mount with hooksConfig { route } to pick the template.
export function TemplateEditorStory({ routes }: { routes: Record<string, StubRoute> }) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(routes);
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim());
      return stubbed(input, init);
    };
  });
  return (
    <Routes>
      <Route path="/settings/summary-templates/:id" element={<TemplateEditorPage />} />
      <Route path="/settings/:section" element={<p data-testid="list-page">Templates list</p>} />
    </Routes>
  );
}
