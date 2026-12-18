import type { TranscriptionStatsView } from '../../../api/transcriptionTypes';

// W1: what the server is doing now. Every figure and the last-7-days wording come from the server.
export function StatsLine({ stats }: { stats: TranscriptionStatsView }) {
  return (
    <p
      className="flex flex-wrap gap-x-5 gap-y-1 px-1 text-meta text-ink-muted"
      data-testid="transcription-stats"
    >
      <span>
        Running: <b className="text-ink">{stats.running}</b>
      </span>
      <span>
        Waiting: <b className="text-ink">{stats.waiting}</b>
      </span>
      {stats.last7DaysLabel && (
        <span>
          Last 7 days: <b className="text-ink">{stats.last7DaysLabel}</b>
        </span>
      )}
      <span className={stats.failed > 0 ? 'font-bold text-danger' : undefined}>
        Failed: {stats.failed > 0 ? stats.failed : <b className="text-ink">{stats.failed}</b>}
      </span>
    </p>
  );
}
