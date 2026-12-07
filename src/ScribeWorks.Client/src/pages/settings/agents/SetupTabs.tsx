import { useRef, useState, type KeyboardEvent } from 'react';
import { useAuthOptions } from '../../../AuthOptionsContext';
import { CopyField } from './CopyField';
import { cursorInstallLink } from './cursorInstallLink';

const TABS = ['Claude', 'Cursor', 'ChatGPT', 'Other clients'] as const;
type Tab = (typeof TABS)[number];

// How the setup text names the sign-in: Google only in Google mode, the proxy's name only behind a proxy, and a plain
// "sign in" while the options are missing or sign-in is off, because a wrong name is worse than none.
function useSignInVia(): string {
  const options = useAuthOptions();
  if (options?.mode === 'google') return ' with Google';
  if (options?.mode === 'proxy' && options.proxy) return ` with ${options.proxy.name}`;
  return '';
}

const claudeCommand = (url: string) => `claude mcp add --transport http scribeworks ${url}`;
const cursorConfig = (url: string) =>
  JSON.stringify({ mcpServers: { scribeworks: { url } } }, null, 2);
const genericConfig = (url: string) =>
  JSON.stringify({ mcpServers: { scribeworks: { type: 'http', url } } }, null, 2);

// The four setup tabs. Every snippet is built from the server's address, so a copy is ready to paste.
export function SetupTabs({ url }: { url: string }) {
  const [tab, setTab] = useState<Tab>('Claude');
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});

  // Arrow keys move between tabs (Home and End jump), and only the selected tab is in the tab order.
  const onKeyDown = (event: KeyboardEvent) => {
    const at = TABS.indexOf(tab);
    const target =
      event.key === 'ArrowRight'
        ? (at + 1) % TABS.length
        : event.key === 'ArrowLeft'
          ? (at - 1 + TABS.length) % TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? TABS.length - 1
              : -1;
    if (target < 0) return;
    event.preventDefault();
    setTab(TABS[target]);
    buttons.current[TABS[target]]?.focus();
  };
  return (
    <div className="grid gap-3">
      <div
        role="tablist"
        aria-label="Set up your agent"
        className="flex gap-1 border-b border-edge"
        onKeyDown={onKeyDown}
      >
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`setup-tab-${name}`}
            ref={(element) => {
              buttons.current[name] = element;
            }}
            aria-selected={tab === name}
            tabIndex={tab === name ? 0 : -1}
            aria-controls="setup-panel"
            className={`-mb-px border-b-2 px-3 py-2 text-meta font-bold ${
              tab === name ? 'border-signal text-ink' : 'border-transparent text-ink-muted'
            }`}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="setup-panel"
        aria-labelledby={`setup-tab-${tab}`}
        className="grid gap-3 text-meta text-ink"
      >
        {tab === 'Claude' && <ClaudeSteps url={url} />}
        {tab === 'Cursor' && <CursorSteps url={url} />}
        {tab === 'ChatGPT' && <ChatGptSteps />}
        {tab === 'Other clients' && <OtherSteps url={url} />}
      </div>
    </div>
  );
}

function ClaudeSteps({ url }: { url: string }) {
  const via = useSignInVia();
  return (
    <>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="grid content-start gap-3">
          <h3 className="font-bold">claude.ai and the Claude apps</h3>
          <ol className="grid list-decimal gap-1 pl-5">
            <li>
              In Claude, open <b>Settings › Connectors</b>.
            </li>
            <li>
              Choose <b>Add custom connector</b>. Name it ScribeWorks and paste the address above.
            </li>
            <li>
              Press <b>Connect</b>. A ScribeWorks window opens: sign in{via} and press Allow.
            </li>
          </ol>
          <p className="text-ink-muted">
            Once it's added on claude.ai, the desktop and phone apps have it too.
          </p>
        </section>
        <section className="grid content-start gap-3">
          <h3 className="font-bold">Claude Code</h3>
          <ol className="grid list-decimal gap-2 pl-5">
            <li>
              In a terminal, run:
              <div className="mt-2">
                <CopyField label="Claude Code command" value={claudeCommand(url)} />
              </div>
            </li>
            <li>
              In Claude Code, run <code className="font-mono">/mcp</code>, pick scribeworks and
              choose <b>Authenticate</b>.
            </li>
            <li>Your browser opens. Sign in and press Allow.</li>
          </ol>
          <p className="text-ink-muted">
            Add <code className="font-mono">--scope user</code> to use it in every project.
          </p>
        </section>
      </div>
    </>
  );
}

function CursorSteps({ url }: { url: string }) {
  return (
    <>
      <p>
        <a className="btn-ghost" href={cursorInstallLink(url)}>
          Add to Cursor
        </a>{' '}
        or add this to <code className="font-mono">~/.cursor/mcp.json</code>:
      </p>
      <CopyField label="Cursor config" value={cursorConfig(url)} multiline />
      <ol className="grid list-decimal gap-1 pl-5">
        <li>
          In <b>Cursor Settings › MCP</b>, scribeworks shows Needs login. Click it.
        </li>
        <li>Your browser opens. Sign in and press Allow.</li>
      </ol>
    </>
  );
}

function ChatGptSteps() {
  const via = useSignInVia();
  return (
    <>
      <ol className="grid list-decimal gap-1 pl-5">
        <li>
          In ChatGPT, open <b>Settings › Apps and connectors</b>. Under <b>Advanced</b>, turn on
          developer mode if your plan needs it.
        </li>
        <li>
          Choose <b>Create</b>. Name it ScribeWorks, paste the address above, and pick OAuth for
          authentication.
        </li>
        <li>
          Press <b>Connect</b>. Sign in{via} and press Allow.
        </li>
      </ol>
      <p className="text-ink-muted">
        Which ChatGPT plans allow custom connectors changes from time to time. If you don't see
        Create, your plan doesn't have it.
      </p>
    </>
  );
}

function OtherSteps({ url }: { url: string }) {
  return (
    <>
      <p>
        ScribeWorks speaks MCP over Streamable HTTP and signs agents in with OAuth. A client that
        supports both needs only the address. Most read a config like this:
      </p>
      <CopyField label="client config" value={genericConfig(url)} multiline />
      <p className="text-ink-muted">
        There's no token to paste. Clients that can't sign in with OAuth can't connect yet.
      </p>
    </>
  );
}
