import { useState } from 'react';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { ImportDialog } from './ImportDialog';

declare global {
  interface Window {
    calls?: string[];
    imported?: number;
  }
}

// Mounts the import dialog open, with the network answered by the golden files. Requests are logged on
// window.calls (with the body for POSTs). `fail` answers a route with a plain error body.
export function ImportDialogStory({
  routes,
  fail,
}: {
  routes?: Record<string, StubRoute>;
  fail?: Record<string, { status: number; error: string; field?: string }>;
}) {
  const [open, setOpen] = useState(true);
  useState(() => {
    stubContract({
      'POST /api/vocabulary/import/preview': 'vocabulary/import-preview.json',
      'POST /api/vocabulary/import': 'vocabulary/import-result.json',
      'POST /api/vocabulary/reclean': { status: 202, file: 'vocabulary/reclean.json' },
      ...routes,
    });
    const inner = globalThis.fetch;
    window.calls = [];
    globalThis.fetch = (input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      const path = String(input);
      window.calls?.push(
        `${method} ${path} ${typeof init?.body === 'string' ? init.body : ''}`.trim(),
      );
      const failure = fail?.[`${method} ${path}`];
      if (failure)
        return Promise.resolve(
          Response.json(
            { error: failure.error, field: failure.field ?? null },
            { status: failure.status },
          ),
        );
      return inner(input, init);
    };
  });
  return (
    <ImportDialog
      list="server"
      open={open}
      onClose={() => setOpen(false)}
      onImported={() => {
        window.imported = (window.imported ?? 0) + 1;
      }}
    />
  );
}
