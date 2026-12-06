import type { RecordingPage } from '../../api/recordingsTypes';
import type { SummaryCard } from '../../api/summaryTypes';
import { CleanupCard } from './cleanup/CleanupCard';
import { SummaryDetails } from './summary/SummaryDetails';

// The owner sees where it came from (phone, upload); a viewer sees who owns it and not the owner's phone (W12).
// summary is the live card, null for a viewer (summaries are the owner's).
export function DetailsPanel({
  recording,
  summary,
}: {
  recording: RecordingPage;
  summary: SummaryCard | null;
}) {
  const owner = recording.access === 'owner';
  const rows: [string, string][] = [
    ...(owner ? [] : [['Owner', recording.ownerName] as [string, string]]),
    [
      'Source',
      owner && recording.phoneName
        ? `${recording.sourceLabel} · ${recording.phoneName}`
        : recording.sourceLabel,
    ],
    ['Recorded', recording.recordedLabel],
    ...(owner && recording.copiedLabel
      ? [['Copied', recording.copiedLabel] as [string, string]]
      : []),
    ...(recording.transcribedLabel
      ? [['Transcribed', recording.transcribedLabel] as [string, string]]
      : []),
    ...(owner && recording.uploadedLabel
      ? [['Uploaded', recording.uploadedLabel] as [string, string]]
      : []),
    ['Model', recording.engine],
    ...(recording.speakers.foundLabel
      ? [['Speakers', recording.speakers.foundLabel] as [string, string]]
      : []),
    ...(recording.speakers.engineLabel
      ? [['Diarization', recording.speakers.engineLabel] as [string, string]]
      : []),
    ...(owner ? [['Audio', recording.audioLabel ?? 'Kept on the phone'] as [string, string]] : []),
  ];
  return (
    <>
      <CleanupCard cleanup={recording.cleanup} recordingId={recording.id} canRun={owner} />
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
        {summary && <SummaryDetails card={summary} />}
      </section>
    </>
  );
}
