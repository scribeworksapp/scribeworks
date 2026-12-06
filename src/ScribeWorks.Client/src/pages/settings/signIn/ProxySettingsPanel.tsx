import type { SignInSettings } from '../../../api/signInSettingsTypes';

// Proxy settings, read-only (W15). Each row's title is its SCRIBEWORKS_* variable, reachable by keyboard focus too.
export function ProxySettingsPanel({ settings }: { settings: SignInSettings }) {
  const rows: { label: string; value: string; setting?: string }[] = [
    ...(settings.proxy?.rows ?? []),
    ...(settings.proxy ? [{ label: 'New people', value: settings.proxy.newPeople }] : []),
    ...(settings.firstAdmin ? [{ label: 'First admin', value: settings.firstAdmin.label }] : []),
  ];
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="signin-proxy-title" className="panel grid gap-3 p-6">
      <h2 id="signin-proxy-title" className="text-lg font-bold text-ink">
        Proxy settings
      </h2>
      <p className="text-meta text-ink-muted">
        Read from the environment. Shown here so you can check them without shell access.
      </p>
      <div className="overflow-hidden rounded-panel border border-edge">
        <table className="w-full border-collapse text-meta">
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={row.label}
                data-testid="signin-proxy-row"
                title={row.setting}
                tabIndex={row.setting ? 0 : undefined}
                className={index === 0 ? '' : 'border-t border-edge'}
              >
                <th scope="row" className="w-48 px-3 py-2.5 text-left font-normal text-ink-muted">
                  {row.label}
                </th>
                <td className="px-3 py-2.5 font-mono text-ink">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-meta text-ink-muted">
        Each value is a <code className="font-mono">SCRIBEWORKS_AUTH_PROXY_*</code> variable. Hover
        a row to see its name. Secrets are never shown.
      </p>
    </section>
  );
}
