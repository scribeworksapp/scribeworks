import { useEffect, useState } from 'react';
import { listDeviceSessions, revokeDeviceSession } from '../../api/deviceSessions';
import type { DeviceRow } from '../../api/deviceSessionsTypes';

// Settings > Phones (C4): each phone signed in as this person. Sign out asks first, then deletes the session.
export function PhonesSection() {
  const [devices, setDevices] = useState<DeviceRow[] | null>(null);
  const [asking, setAsking] = useState<DeviceRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void listDeviceSessions().then((view) => {
      if (live) setDevices(view.devices);
    });
    return () => {
      live = false;
    };
  }, []);

  const signOut = async (device: DeviceRow) => {
    try {
      await revokeDeviceSession(device.id);
      setDevices((current) => (current ?? []).filter((d) => d.id !== device.id));
      setError(null);
    } catch {
      setError(`Couldn't sign out ${device.deviceName}. Try again.`);
    }
    setAsking(null);
  };

  if (devices === null) return <p className="text-meta text-ink-muted">Loading phones…</p>;

  return (
    <section aria-labelledby="phones-title" className="grid gap-3">
      <h2 id="phones-title" className="text-base font-bold text-ink">
        Phones
      </h2>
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
        <ul className="panel divide-y divide-edge">
          {devices.map((device) => (
            <li
              key={device.id}
              data-testid="phone"
              className="flex items-start justify-between gap-3 p-3 text-meta"
            >
              <div className="grid">
                <span data-testid="phone-name" className="font-semibold text-ink">
                  {device.deviceName}
                  {device.current && <span className="ml-2 text-ink-muted">This phone</span>}
                </span>
                <span className="text-ink-muted">Signed in {device.signedInLabel}</span>
                <span className="text-ink-muted">Last used {device.lastUsedLabel}</span>
              </div>
              <button
                type="button"
                className="btn-ghost"
                aria-label={`Sign out ${device.deviceName}`}
                onClick={() => setAsking(device)}
              >
                Sign out
              </button>
            </li>
          ))}
        </ul>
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
