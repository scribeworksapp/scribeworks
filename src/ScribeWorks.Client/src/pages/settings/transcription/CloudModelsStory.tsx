import { useEffect, useState } from 'react';
import type { TranscriptionAdminView } from '../../../api/transcriptionTypes';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { CloudModelsCard } from './CloudModelsCard';
import { transcriptionRoutes } from './TranscriptionSectionStory';

export type CloudStart =
  'allowed' | 'one-added' | 'off' | 'off-with-models' | 'empty' | 'no-providers';

function startView(view: TranscriptionAdminView, start: CloudStart): TranscriptionAdminView {
  switch (start) {
    case 'allowed':
      return view;
    case 'one-added':
      return {
        ...view,
        cloudModels: view.cloudModels.filter((m) => m.modelId === 'openai/gpt-4o-transcribe'),
      };
    case 'off':
      return { ...view, cloudAllowed: false, cloudModels: [] };
    case 'off-with-models':
      return { ...view, cloudAllowed: false };
    case 'empty':
      return { ...view, cloudModels: [] };
    case 'no-providers':
      return { ...view, providers: [] };
  }
}

// The cloud card on its own, holding the page view the way the section does: what a write answers replaces it. Each
// request is logged on window.calls as "METHOD path body".
export function CloudModelsStory({
  start = 'allowed',
  routes = {},
}: {
  start?: CloudStart;
  routes?: Record<string, StubRoute>;
}) {
  const [view, setView] = useState<TranscriptionAdminView | null>(null);
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(
      transcriptionRoutes({
        'GET /api/admin/transcription/cloud-start': 'transcription/admin-cloud.json',
        'PUT /api/admin/transcription/offer': 'transcription/admin-cloud.json',
        'PUT /api/admin/transcription/default': 'transcription/admin-cloud.json',
        'PUT /api/admin/transcription/cloud-allowed': 'transcription/admin-cloud.json',
        'POST /api/admin/transcription/cloud': 'transcription/admin-cloud.json',
        'DELETE /api/admin/transcription/cloud': 'transcription/admin-cloud.json',
        ...routes,
      }),
    );
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (!String(input).endsWith('/cloud-start'))
        calls.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim());
      return stubbed(input, init);
    };
  });
  // The golden page is read through the stubbed network, then shaped to the starting state.
  useEffect(() => {
    void fetch('/api/admin/transcription/cloud-start')
      .then((r) => r.json() as Promise<TranscriptionAdminView>)
      .then((loaded) => setView(startView(loaded, start)));
  }, [start]);
  if (view === null) return null;
  return <CloudModelsCard view={view} onUpdated={setView} />;
}
