import { useEffect, useState } from 'react';
import type { CleanupSettingsView } from '../../core/cleanup/types';
import { useServices } from '../../services/ServicesProvider';
import type { GroupSummary } from '../registry';
import { cleanupSummaryText } from './cleanupText';

// The group's line: the default mode and what opens first, "Off", or that the server has no AI provider. It describes
// a choice, so it never needs action.
export function useCleanupSummary(): GroupSummary {
  const { api, ai } = useServices();
  const [settings, setSettings] = useState<CleanupSettingsView | null>(null);
  const [noAi, setNoAi] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .getCleanupSettings()
      .then((value) => live && setSettings(value))
      .catch(() => undefined);
    ai.getAiSettings()
      .then((value) => live && setNoAi(value.notSetUp))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, ai]);

  return { text: cleanupSummaryText(settings, noAi), needsAction: false };
}
