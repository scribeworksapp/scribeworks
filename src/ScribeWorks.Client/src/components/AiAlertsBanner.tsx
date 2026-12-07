import { useEffect, useState } from 'react';
import { aiApi } from '../api/ai';
import type { AiAlertView } from '../api/aiTypes';

// Provider problems for admins, under the top bar. TODO: replaced by the real banner (actions, dismiss).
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
    <div data-testid="ai-alerts" role="status">
      {alerts.map((alert) => (
        <p key={`${alert.code}:${alert.providerId}`}>{alert.title}</p>
      ))}
    </div>
  );
}
