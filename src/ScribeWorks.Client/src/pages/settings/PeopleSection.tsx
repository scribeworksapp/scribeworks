import { useCallback, useEffect, useRef, useState } from 'react';
import { setInviteRole } from '../../api/adminInvites';
import { ApiError } from '../../api/client';
import { approvePerson, listPeople, rejectPerson, setPersonRole } from '../../api/people';
import type { People, PersonRole } from '../../api/peopleTypes';
import { SearchIcon } from '../../components/icons';
import { Avatar } from '../recording/share/Avatar';
import { useLiveEvent, useReReadOnLive } from '../../realtime/hooks';
import { useAuthOptions } from '../../AuthOptionsContext';
import { useMe } from '../../SignInGate';
import { InviteRowActions } from './people/InviteRowActions';
import { InviteDialog } from './people/InviteDialog';
import { PersonRowActions } from './people/PersonRowActions';
import {
  FILTERS,
  friendlyError,
  tableRows,
  visibleRows,
  type PeopleFilter,
} from './people/peopleView';
import { SignupLine } from './people/SignupLine';
import { StatusPill } from './people/StatusPill';

const TD = 'px-3 py-2.5';
const roleSelect = 'field py-1 pr-6 font-medium text-ink';

// Settings > People (C3), for admins: sign-up line, filters, roles, status and open invites. onPendingChange keeps the
// tab badge in step with the list this section loads. It re-reads the view after every action, when someone signs up
// or is approved, rejected or invited elsewhere (peopleChanged) and when the live connection comes back.
type Props = { onPendingChange?: (pending: number) => void };

export function PeopleSection({ onPendingChange }: Props) {
  const me = useMe();
  const options = useAuthOptions();
  const inProxyMode = options?.mode === 'proxy';
  const [view, setView] = useState<People | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<PeopleFilter>('all');
  const [query, setQuery] = useState('');
  const [inviting, setInviting] = useState(false);
  const isAdmin = me?.isAdmin === true;

  // Report the pending count whenever the list changes, including the first load.
  useEffect(() => {
    if (view) onPendingChange?.(view.counts.waiting);
  }, [view, onPendingChange]);

  const failed = (e: unknown) =>
    setError(friendlyError(e instanceof Error ? e.message : 'That did not work'));

  // Latest wins: a read applies only while mounted and when no later read has started since.
  const mounted = useRef(true);
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!isAdmin) return;
    const id = ++seq.current;
    const current = () => mounted.current && id === seq.current;
    listPeople().then(
      (people) => {
        if (current()) setView(people);
      },
      (e: unknown) => {
        if (current()) setError(e instanceof Error ? e.message : 'Could not load people');
      },
    );
  }, [isAdmin]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(load, [load]);
  useLiveEvent((e) => {
    if (e.type === 'peopleChanged') load();
  });
  useReReadOnLive(load);

  if (!isAdmin) return null;

  async function act(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      if (mounted.current) failed(e);
      return;
    }
    load();
  }

  // C5. A refusal leaves the select on the role the list holds (it is controlled by it) and says why.
  async function changeInviteRole(id: string, role: PersonRole) {
    setError(null);
    try {
      await setInviteRole(id, role);
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof ApiError && e.status === 404) {
        setError('That invite is no longer open.');
        load();
      } else if (e instanceof ApiError && e.status === 403) {
        setError('Only admins can change an invite\u2019s role.');
      } else {
        failed(e);
      }
      return;
    }
    load();
  }

  const rows = view ? visibleRows(tableRows(view), filter, query) : [];
  const count = (id: PeopleFilter) => (view ? view.counts[id] : 0);

  return (
    <section className="panel grid gap-3 p-6" aria-labelledby="people-heading">
      <h2 id="people-heading" className="text-lg font-bold text-ink">
        People
      </h2>
      {view && <SignupLine signup={view.signup} />}
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative">
          <span className="sr-only">Find people</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            placeholder="Find people"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="field w-64 pl-9"
          />
        </label>
        <div
          role="group"
          aria-label="Show"
          className="flex overflow-hidden rounded-panel border border-edge-strong"
        >
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 text-meta font-bold ${
                filter === id ? 'bg-ink text-ground' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label} <span className="font-medium opacity-70">{count(id)}</span>
            </button>
          ))}
        </div>
        {!inProxyMode && (
          <button
            type="button"
            className="btn-signal ml-auto"
            aria-haspopup="dialog"
            aria-expanded={inviting}
            onClick={() => setInviting(true)}
          >
            + Invite people
          </button>
        )}
      </div>
      <div className="overflow-x-auto rounded-panel border border-edge">
        <table className="w-full border-collapse text-meta">
          <thead>
            <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
              {['Person', 'Email', 'Role', 'Status', 'Recordings'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2.5 font-bold">
                  {h}
                </th>
              ))}
              <th scope="col" className="px-3 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) =>
              row.kind === 'person' ? (
                <tr key={row.key} className="border-t border-edge">
                  <td className={TD}>
                    <span className="flex items-center gap-2.5">
                      <Avatar name={row.person.name} photoUrl={row.person.photoUrl} />
                      <span>
                        <span className="font-semibold text-ink">{row.person.name}</span>
                        {row.person.isYou && <span className="text-ink-muted"> (you)</span>}
                      </span>
                    </span>
                  </td>
                  <td className={TD}>{row.person.email}</td>
                  <td className={TD}>
                    {row.person.status === 'disabled' ? (
                      <span className="rounded-panel border border-dashed border-edge-strong px-3 py-1 text-ink-faint">
                        {row.person.role === 'admin' ? 'Admin' : 'Member'}
                      </span>
                    ) : (
                      <select
                        aria-label={`Role for ${row.person.name}`}
                        className={roleSelect}
                        value={row.person.role}
                        onChange={(e) =>
                          void act(() => setPersonRole(row.person.id, e.target.value as PersonRole))
                        }
                      >
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                      </select>
                    )}
                  </td>
                  <td className={TD}>
                    <StatusPill status={row.person.status} />
                  </td>
                  <td className={`${TD} tabular-nums`}>{row.person.recordings}</td>
                  <td className={`${TD} text-right`}>
                    <PersonRowActions
                      person={row.person}
                      onApprove={() => void act(() => approvePerson(row.person.id))}
                      onReject={() => void act(() => rejectPerson(row.person.id))}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={row.key} className="border-t border-edge">
                  <td className={`${TD} text-ink-muted`}>
                    <span className="flex items-center gap-2.5">
                      <Avatar name="?" />
                      Not signed in yet
                    </span>
                  </td>
                  <td className={TD}>{row.invite.email}</td>
                  <td className={TD}>
                    <select
                      aria-label={`Role for ${row.invite.email}`}
                      className={roleSelect}
                      value={row.invite.role}
                      onChange={(e) =>
                        void changeInviteRole(row.invite.id, e.target.value as PersonRole)
                      }
                    >
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                    </select>
                  </td>
                  <td className={TD}>
                    <StatusPill status="invited" expiresLabel={row.invite.expiresLabel} />
                  </td>
                  <td className={TD}>&ndash;</td>
                  <td className={`${TD} text-right`}>
                    <InviteRowActions
                      invite={row.invite}
                      onDone={load}
                      onError={(e) => {
                        if (mounted.current) failed(e);
                      }}
                    />
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <InviteDialog open={inviting} onClose={() => setInviting(false)} onCreated={load} />
    </section>
  );
}
