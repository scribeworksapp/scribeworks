import type { RecordingPage } from '../../api/recordingsTypes';

export function DetailsPanel({ recording }: { recording: RecordingPage }) {
  const rows: [string, string][] = [
    ['Source', recording.sourceLabel],
    ['Recorded', recording.recordedLabel],
    ...(recording.copiedLabel ? [['Copied', recording.copiedLabel] as [string, string]] : []),
    ...(recording.transcribedLabel
      ? [['Transcribed', recording.transcribedLabel] as [string, string]]
      : []),
    ['Uploaded', recording.uploadedLabel],
    ['Phone', recording.phoneName ?? '—'],
    ['Model', recording.engine],
    ...(recording.speakers.foundLabel
      ? [['Speakers', recording.speakers.foundLabel] as [string, string]]
      : []),
    ...(recording.speakers.engineLabel
      ? [['Diarization', recording.speakers.engineLabel] as [string, string]]
      : []),
    ['Audio', recording.audioLabel ?? 'Kept on the phone'],
  ];
  return (
    <section aria-label="Details" className="panel p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Recording</h2>
      <dl className="mt-3 grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
