import { useEffect, useState } from 'react';
import type { AgentsView } from '../../../api/agentsTypes';
import { AuthOptionsProvider } from '../../../AuthOptionsContext';
import { stubContract } from '../../../test-support/stubContract';
import { ConnectPanel } from './ConnectPanel';

// The story's globals, for its spec to read and drive.
export type ConnectStoryWindow = {
  // Each request as "METHOD path body".
  calls: string[];
  // How many times the panel asked its page to re-read.
  changed: number;
};

// Mounts the Connect panel for its component test with C3's golden view (a golden file, plus a patch). A PUT is answered with the golden view and logged with its body.
export function ConnectPanelStory({
  golden = 'agents/agents-page.json',
  patch,
  proxy = false,
  authOptions,
}: {
  golden?: string;
  patch?: Partial<AgentsView>;
  // Serve the identity-proxy sign-in options instead of Google's.
  proxy?: boolean;
  // Make the options request fail (500) or come back empty (204), for the text that must not guess a sign-in.
  authOptions?: 'failed' | 'absent';
}) {
  const [view, setView] = useState<AgentsView | null>(null);
  useState(() => {
    const story = window as unknown as ConnectStoryWindow;
    story.calls = [];
    story.changed = 0;
    stubContract({
      'GET /api/auth/options':
        authOptions === 'failed'
          ? { status: 500 }
          : authOptions === 'absent'
            ? { status: 204 }
            : proxy
              ? 'identity/auth-options-proxy.json'
              : 'identity/auth-options.json',
      'GET /api/agents': golden,
      'PUT /api/admin/agents': 'agents/agents-page.json',
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      story.calls.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`);
      return stubbed(input, init);
    };
  });
  useEffect(() => {
    void fetch('/api/agents')
      .then((r) => r.json() as Promise<AgentsView>)
      .then((v) => setView({ ...v, ...patch }));
  }, [patch]);
  if (!view) return null;
  return (
    <AuthOptionsProvider>
      <ConnectPanel
        view={view}
        onChanged={() => {
          (window as unknown as ConnectStoryWindow).changed++;
        }}
      />
    </AuthOptionsProvider>
  );
}
