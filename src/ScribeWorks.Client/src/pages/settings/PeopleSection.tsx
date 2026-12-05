import { useCallback, useEffect, useRef, useState } from 'react';
import { approvePerson, listPeople, rejectPerson } from '../../api/people';
import type { PersonRow } from '../../api/peopleTypes';
import { useLiveEvent, useReReadOnLive } from '../../realtime/hooks';
import { useMe } from '../../SignInGate';

const roleLabel = { waiting: 'Waiting', active: 'Approved', disabled: 'Rejected' } as const;

const PILL = 'inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold';
const pillClass = {
  pending: `${PILL} border-transparent bg-wait-soft text-wait`,
  admin: `${PILL} border-edge-strong text-ink`,
  neutral: `${PILL} border-edge text-ink-muted`,
};

function rolePill(row: PersonRow) {
  if (row.role === 'admin') return <span className={pillClass.admin}>Admin</span>;
  return (
    <span className={row.status === 'waiting' ? pillClass.pending : pillClass.neutral}>
      {roleLabel[row.status]}
    </span>
  );
}

// Settings > People (C5), for admins. onPendingChange keeps the tab badge in step with the list this section loads.
// It re-reads the list when someone signs up or is approved or rejected elsewhere (peopleChanged) and when the live
// connection comes back.
type Props = { onPendingChange?: (pending: number) => void };

export function PeopleSection({ onPendingChange }: Props) {
  const me = useMe();
  const [rows, setRows] = useState<PersonRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const isAdmin = me?.isAdmin === true;

  // Report the pending count whenever the list changes, including the first load.
  useEffect(() => {
    if (rows) onPendingChange?.(rows.filter((r) => r.status === 'waiting').length);
  }, [rows, onPendingChange]);

  const failed = (e: unknown) => setError(e instanceof Error ? e.message : 'That did not work');

  // Latest wins: a read applies only while mounted and when no later read has started since.
  const mounted = useRef(true);
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!isAdmin) return;
    const id = ++seq.current;
    const current = () => mounted.current && id === seq.current;
    listPeople().then(
      (people) => {
        if (current()) setRows(people.people);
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

  async function act(action: (id: string) => Promise<void>, id: string) {
    setError(null);
    setConfirming(null);
    try {
      await action(id);
    } catch (e) {
      if (mounted.current) failed(e);
      return;
    }
    load();
  }

  return (
    <section className="panel grid gap-3 p-6" aria-labelledby="people-heading">
      <h2 id="people-heading" className="text-lg font-bold text-ink">
        People
      </h2>
      <p className="text-meta text-ink-muted">
        The first admin is{' '}
        <code className="font-mono text-[12.5px] font-semibold text-ink">
          SCRIBEWORKS_ADMIN_EMAIL
        </code>
        , honoured only while there is no admin. Anyone else who signs in with Google waits here
        until an admin approves them.
      </p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="overflow-hidden rounded-panel border border-edge">
        <table className="w-full border-collapse text-meta">
          <thead>
            <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
              <th scope="col" className="px-3 py-2.5 font-bold">
                Person
              </th>
              <th scope="col" className="px-3 py-2.5 font-bold">
                Role
              </th>
              <th scope="col" className="px-3 py-2.5 font-bold">
                Since
              </th>
              <th scope="col" className="px-3 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((row) => (
              <tr key={row.id} className="border-t border-edge">
                <td className="px-3 py-2.5">
                  <div className="font-semibold text-ink">{row.name}</div>
                  <div className="text-ink-muted">{row.email}</div>
                </td>
                <td className="px-3 py-2.5">{rolePill(row)}</td>
                <td className="px-3 py-2.5">{row.joinedLabel}</td>
                <td className="px-3 py-2.5 text-right">
                  {confirming === row.id ? (
                    <span className="inline-flex items-center gap-2">
                      <span>Reject {row.name}?</span>
                      <button
                        type="button"
                        className="font-bold text-danger"
                        onClick={() => void act(rejectPerson, row.id)}
                      >
                        Yes, reject
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setConfirming(null)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-3">
                      {row.status !== 'active' && (
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => void act(approvePerson, row.id)}
                        >
                          Approve
                        </button>
                      )}
                      {row.status !== 'disabled' && row.role !== 'admin' && (
                        <button
                          type="button"
                          className="font-bold text-danger"
                          onClick={() => setConfirming(row.id)}
                        >
                          Reject
                        </button>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
