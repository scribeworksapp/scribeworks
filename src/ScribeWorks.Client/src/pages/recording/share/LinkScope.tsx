import type { LinkScope as Scope } from '../../../api/sharingTypes';
import { LinkIcon } from './ShareIcons';

type Props = {
  scope: Scope;
  publicLinksEnabled: boolean;
  host: string;
  disabled: boolean;
  onChange: (scope: Scope) => void;
};

type Option = { value: Scope | 'public'; title: string; hint: string };

// The three link scopes. "public" is never selectable in SCR-8: it shows as off.
export function LinkScope({ scope, publicLinksEnabled, host, disabled, onChange }: Props) {
  const options: Option[] = [
    {
      value: 'people',
      title: 'Only people added above',
      hint: 'The link opens it for them and no one else.',
    },
    {
      value: 'server',
      title: 'Anyone on this server with the link',
      hint: `They must be signed in to ${host}. They can view it.`,
    },
    {
      value: 'public',
      title: 'Anyone with the link, signed in or not',
      hint: "Turned off by the server's settings.",
    },
  ];
  return (
    <div role="radiogroup" aria-label="Who can open the link" className="grid gap-1">
      {options.map((o) => {
        const off = o.value === 'public' && !publicLinksEnabled;
        const locked = off || disabled;
        const on = o.value === scope;
        return (
          <label
            key={o.value}
            className={`flex items-start gap-3 rounded-lg border px-3 py-2 ${
              on ? 'border-ink bg-ground' : 'border-edge'
            } ${locked ? 'text-ink-faint' : 'cursor-pointer text-ink'}`}
          >
            <input
              type="radio"
              name="link-scope"
              disabled={locked}
              checked={on}
              onChange={() => o.value !== 'public' && onChange(o.value)}
              className="mt-1"
            />
            <span className="grid flex-1">
              <b>{o.title}</b>
              <span className="text-meta text-ink-muted">{o.hint}</span>
            </span>
            {on && o.value === 'server' && <LinkIcon className="size-4 text-ink-faint" />}
            {off && <span className="text-meta text-ink-faint">Off on this server</span>}
          </label>
        );
      })}
    </div>
  );
}
