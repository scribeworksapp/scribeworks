import { useEffect, useState } from 'react';
import { aiApi } from '../api/ai';
import type { AiAlertView } from '../api/aiTypes';
import { AiAlertItem } from './aiAlerts/AiAlertItem';

// Provider problems for admins, under the top bar: one banner per alert.
export function AiAlertsBanner() {
  const [alerts, setAlerts] = useState<AiAlertView[]>([]);
  useEffect(() => {
    let live = true;
    aiApi
      .alerts()
      .then((next) => live && setAlerts(next))
      .catch(() => live && setAlerts([]));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div data-testid="ai-alerts" className="mb-4 grid gap-3 empty:hidden">
      {alerts.map((alert) => (
        <AiAlertItem key={`${alert.code}:${alert.providerId}:${alert.title}`} alert={alert} />
      ))}
    </div>
  );
}
