import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { summaryApi } from '../../../api/summary';
import type { CardProps } from './types';

// A template change that is waiting for the person to confirm replacing a hand edit (W9).
export type PendingRegenerate = { templateId: string | null; templateName: string | null };

// Regenerate (same template) or switch template. Over a hand-edited summary it asks first (D4).
export function useRegenerate(recordingId: string, { card, onCard }: CardProps) {
  const [pending, setPending] = useState<PendingRegenerate | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(templateId: string | null) {
    setBusy(true);
    setProblem(null);
    setPending(null);
    try {
      onCard(await summaryApi.summarise(recordingId, templateId ? { templateId } : {}));
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return {
    pending,
    busy,
    problem,
    request(templateId: string | null, templateName: string | null) {
      if (card.editedLabel !== null) setPending({ templateId, templateName });
      else void run(templateId);
    },
    confirm: () => (pending === null ? Promise.resolve() : run(pending.templateId)),
    choose: (templateId: string, templateName: string) => setPending({ templateId, templateName }),
    cancel: () => setPending(null),
  };
}
