import { useCallback, useEffect, useRef, useState } from 'react';
import { listDeviceSessions, revokeDeviceSession } from '../../api/deviceSessions';
import { PhoneIcon } from '../../components/icons';
import type { PhoneRow } from '../../api/deviceSessionsTypes';
import { useLiveEvent, useReReadOnLive } from '../../realtime/hooks';

// Settings > Phones (C4): each phone signed in as this person. Sign out asks first, then deletes the session. It re-reads
// the list when a phone signs in or out (devicesChanged) and when the live connection comes back.
export function PhonesSection() {
  const [devices, setDevices] = useState<PhoneRow[] | null>(null);
  const [asking, setAsking] = useState<PhoneRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Latest wins: a read applies only while mounted and when no later read or sign-out has started since.
  const mounted = useRef(true);
  const seq = useRef(0);
  const load = useCallback(() => {
    const id = ++seq.current;
    listDeviceSessions().then(
      (view) => {
        if (mounted.current && id === seq.current) setDevices(view.devices);
      },
      () => {
        if (mounted.current && id === seq.current) setError("Couldn't load phones. Try again.");
      },
    );
  }, []);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);
  useLiveEvent((e) => {
    if (e.type === 'devicesChanged') load();
  });
  useReReadOnLive(load);

  const signOut = async (device: PhoneRow) => {
    try {
      await revokeDeviceSession(device.id);
      seq.current++; // a read already in flight may still list this phone; the devicesChanged it raises re-reads.
      setDevices((current) => (current ?? []).filter((d) => d.id !== device.id));
      setError(null);
    } catch {
      setError(`Couldn't sign out ${device.deviceName}. Try again.`);
    }
    setAsking(null);
  };

  if (devices === null)
    return error === null ? (
      <p className="text-meta text-ink-muted">Loading phones…</p>
    ) : (
      <p role="alert" data-testid="phones-error" className="text-meta text-danger">
        {error}
      </p>
    );

  return (
    <section aria-labelledby="phones-title" className="panel grid gap-3 p-6">
      <h2 id="phones-title" className="text-lg font-bold text-ink">
        Phones signed in
      </h2>
      <p className="text-meta text-ink-muted">
        Phones that can upload to this server. Signing a phone out stops its uploads. Anything
        already on the server stays.
      </p>
      {error !== null && (
        <p role="alert" data-testid="phones-error" className="text-meta text-danger">
          {error}
        </p>
      )}
      {devices.length === 0 ? (
        <p data-testid="phones-empty" className="text-meta text-ink-muted">
          No phones are signed in.
        </p>
      ) : (
        <div className="overflow-hidden rounded-panel border border-edge">
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Phone
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Sources
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Last used
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-bold">
                  Recordings
                </th>
                <th scope="col" className="px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {devices.map((device) => (
                <tr key={device.id} data-testid="phone" className="border-t border-edge">
                  <td className="px-3 py-2.5">
                    <span
                      data-testid="phone-name"
                      className="inline-flex items-center gap-2 font-bold text-ink"
                    >
                      <PhoneIcon className="size-4 text-ink-muted" />
                      {device.deviceName}
                      {device.current && (
                        <span className="font-normal text-ink-muted">This phone</span>
                      )}
                    </span>
                    <div className="text-ink-muted">Signed in {device.signedInLabel}</div>
                  </td>
                  <td data-testid="phone-sources" className="px-3 py-2.5 text-ink">
                    {device.sources.length === 0 ? '—' : device.sources.join(', ')}
                  </td>
                  <td className="px-3 py-2.5 text-ink">{device.lastUsedLabel}</td>
                  <td data-testid="phone-recordings" className="px-3 py-2.5 text-right text-ink">
                    {device.recordings}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      className="font-bold text-danger"
                      aria-label={`Sign out ${device.deviceName}`}
                      onClick={() => setAsking(device)}
                    >
                      Sign out
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {asking !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="phones-ask"
          className="panel grid gap-3 p-4"
        >
          <h3 id="phones-ask" className="text-base font-bold text-ink">
            Sign out {asking.deviceName}?
          </h3>
          <p className="text-meta text-ink-muted">The app will need to sign in again.</p>
          <div className="flex gap-2">
            <button type="button" className="btn-signal" onClick={() => void signOut(asking)}>
              Sign out
            </button>
            <button type="button" className="btn-ghost" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
