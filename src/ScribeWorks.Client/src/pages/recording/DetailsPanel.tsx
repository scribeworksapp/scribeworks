import type { ReactNode } from 'react';
import { LockScreenTag } from '../../components/LockScreenTag';
import type { RecordingPage } from '../../api/recordingsTypes';
import type { SummaryCard } from '../../api/summaryTypes';
import { AiCard } from './ai/AiCard';
import { CleanupCard } from './cleanup/CleanupCard';
import { LanguagesCard } from './languages/LanguagesCard';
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
  const rows: [string, ReactNode][] = [
    ...(owner ? [] : [['Owner', recording.ownerName] as [string, ReactNode]]),
    [
      'Source',
      <span key="source" className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
        {recording.sourceLabel}
        {recording.startedFromLockScreen && <LockScreenTag />}
      </span>,
    ],
    ['Recorded', recording.recordedLabel],
    ...(owner && recording.copiedLabel
      ? [['Copied', recording.copiedLabel] as [string, ReactNode]]
      : []),
    ...(recording.transcribedLabel
      ? [['Transcribed', recording.transcribedLabel] as [string, ReactNode]]
      : []),
    ...(owner && recording.uploadedLabel
      ? [['Uploaded', recording.uploadedLabel] as [string, ReactNode]]
      : []),
    ...(owner && recording.phoneName
      ? [['Phone', recording.phoneName] as [string, ReactNode]]
      : []),
    ['Model', recording.engine],
    ...(recording.speakers.foundLabel
      ? [['Speakers', recording.speakers.foundLabel] as [string, ReactNode]]
      : []),
    ...(recording.speakers.peopleLabel
      ? [['People', recording.speakers.peopleLabel] as [string, ReactNode]]
      : []),
    ...(recording.speakers.engineLabel
      ? [['Diarization', recording.speakers.engineLabel] as [string, ReactNode]]
      : []),
    ...(owner
      ? [['Audio', recording.audioLabel ?? 'Kept on the phone'] as [string, ReactNode]]
      : []),
  ];
  return (
    <>
      <CleanupCard cleanup={recording.cleanup} recordingId={recording.id} canRun={owner} />
      {recording.languages && (
        <LanguagesCard languages={recording.languages} durationMs={recording.durationMs} />
      )}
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
      {owner && <AiCard recordingId={recording.id} />}
    </>
  );
}
