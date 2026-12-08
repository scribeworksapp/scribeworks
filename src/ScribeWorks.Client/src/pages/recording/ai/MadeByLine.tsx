import { WherePill } from '../../settings/ai/section/WherePill';
import { useRecordingAi } from './useRecordingAi';

// "Made by <model> · <provider> · <Local|Cloud>" under the summary, or the fallback wording.
export function MadeByLine({ recordingId }: { recordingId: string }) {
  const view = useRecordingAi(recordingId);
  const summary = view?.tasks.find((task) => task.task === 'summary');
  if (!summary) return <p data-testid="made-by" className="hidden" />;
  return (
    <p
      data-testid="made-by"
      className="flex flex-wrap items-center gap-1 px-3 pt-2 text-meta text-ink-muted"
    >
      <span>
        {summary.byFallback ? 'Made by the fallback' : 'Made by'} {summary.modelLabel} ·{' '}
        {summary.providerName}
      </span>
      <WherePill where={summary.where} />
    </p>
  );
}
