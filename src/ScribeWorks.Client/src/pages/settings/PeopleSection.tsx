import { useCallback, useEffect, useRef, useState } from 'react';
import { approvePerson, listPeople, rejectPerson } from '../../api/people';
import type { PersonRow } from '../../api/peopleTypes';
import { useLiveEvent, useReReadOnLive } from '../../realtime/hooks';
import { useMe } from '../../SignInGate';

const roleLabel = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' } as const;

// Settings > People (C5), for admins. It re-reads the list when someone signs up or is approved or rejected elsewhere
// (peopleChanged) and when the live connection comes back.
export function PeopleSection() {
  const me = useMe();
  const [rows, setRows] = useState<PersonRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const isAdmin = me?.isAdmin === true;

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
        if (current()) setRows(people.rows);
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
    <section className="panel p-6" aria-labelledby="people-heading">
      <h2 id="people-heading" className="text-lg font-bold text-ink">
        People
      </h2>
      <p className="mt-2 text-meta text-ink-muted">
        The first admin is SCRIBEWORKS_ADMIN_EMAIL, honoured only while there is no admin. Anyone
        else who signs in with Google waits here until an admin approves them.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-meta text-danger">
          {error}
        </p>
      )}
      <table className="mt-4 w-full border-collapse text-meta">
        <thead>
          <tr className="text-left text-xs tracking-wider text-ink-muted uppercase">
            <th scope="col" className="py-2 font-bold">
              Person
            </th>
            <th scope="col" className="py-2 font-bold">
              Role
            </th>
            <th scope="col" className="py-2 font-bold">
              Since
            </th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {(rows ?? []).map((row) => (
            <tr key={row.id} className="border-t border-edge">
              <td className="py-2">
                <div className="font-semibold text-ink">{row.name}</div>
                <div className="text-ink-muted">{row.email}</div>
              </td>
              <td className="py-2">{row.isAdmin ? 'Admin' : roleLabel[row.state]}</td>
              <td className="py-2">{row.joinedLabel}</td>
              <td className="py-2 text-right">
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
                    <button type="button" className="btn-ghost" onClick={() => setConfirming(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-3">
                    {row.state !== 'approved' && (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => void act(approvePerson, row.id)}
                      >
                        Approve
                      </button>
                    )}
                    {row.state !== 'rejected' && !row.isAdmin && (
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
    </section>
  );
}
