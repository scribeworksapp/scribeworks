import { useEffect, useRef, useState, type FormEvent } from 'react';
import { backupsApi } from '../../../api/backups';
import type { BackupField, BackupTestView, BackupsView } from '../../../api/backupsTypes';
import { ApiError } from '../../../api/client';
import { DestinationCard } from './DestinationCard';
import { PassphraseCard } from './PassphraseCard';
import { SaveRow } from './SaveRow';
import { ScheduleCard } from './ScheduleCard';
import {
  toDraft,
  toSettingsRequest,
  toTestRequest,
  type Draft,
  type DraftChange,
} from './settingsDraft';
import { useSchedulePreview } from './useSchedulePreview';

const SAVE_FAILED = "Couldn't save the settings. Try again.";
const TEST_FAILED = "Couldn't test the connection. Try again.";
const DESTINATION: (keyof Draft)[] = [
  'provider',
  'bucket',
  'region',
  'endpointUrl',
  'prefix',
  'forcePathStyle',
  'accessKeyId',
  'secretKey',
  'folderPath',
];

// A refused save or test. No field means it is said beside Save.
type Failure = { field?: BackupField; message: string };

type Props = {
  view: BackupsView;
  onUpdated: (view: BackupsView) => void;
  // True while something typed isn't saved.
  onUnsaved: (unsaved: boolean) => void;
};

// The destination, the schedule and the passphrase, saved together.
export function SettingsForm({ view, onUpdated, onUnsaved }: Props) {
  // Only what differs from the saved settings, so a re-read never touches typing.
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<BackupTestView | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // A test's answer counts only while the destination it tested is still typed.
  const tested = useRef(0);

  const saved = toDraft(view.settings);
  const draft = { ...saved, ...edits };
  const unsaved = Object.keys(edits).length > 0;
  const { passphraseGeneration: generation, hasSecretKey, savedLabel } = view.settings;
  const unreadable = view.status.kind === 'unreadable';
  const mode = generation === 0 || unreadable ? 'first' : changing ? 'change' : 'saved';
  const schedule = useSchedulePreview(draft.cron, draft.enabled, {
    cron: saved.cron,
    schedule: view.schedule,
  });

  useEffect(() => onUnsaved(unsaved), [unsaved, onUnsaved]);

  useEffect(() => {
    if (failure?.field)
      form.current
        ?.querySelector<HTMLInputElement>(
          failure.field === 'provider'
            ? 'input[name="provider"]:checked'
            : `input[name="${failure.field}"]`,
        )
        ?.focus();
  }, [failure]);

  const change: DraftChange = (patch) => {
    const keys = Object.keys(patch) as (keyof Draft)[];
    setEdits((before) => {
      const next: Partial<Draft> = { ...before, ...patch };
      for (const key of keys) if (next[key] === saved[key]) delete next[key];
      return next;
    });
    if (keys.some((key) => key === failure?.field)) setFailure(null);
    if (keys.some((key) => DESTINATION.includes(key))) {
      tested.current++;
      setTesting(false);
      setResult(null);
    }
  };

  const failed = (e: unknown, otherwise: string) => {
    if (!(e instanceof ApiError)) return setFailure({ message: otherwise });
    const field = e.field as BackupField | undefined;
    // The box a passphrase error belongs under has to be there.
    if (field === 'passphrase') setChanging(true);
    setFailure({ field, message: e.message });
  };

  const test = () => {
    const mine = ++tested.current;
    setTesting(true);
    setResult(null);
    setFailure(null);
    backupsApi.test(toTestRequest(draft)).then(
      (answer) => {
        if (mine !== tested.current) return;
        setTesting(false);
        setResult(answer);
      },
      (e: unknown) => {
        if (mine !== tested.current) return;
        setTesting(false);
        if (e instanceof ApiError && e.field) failed(e, TEST_FAILED);
        else setResult({ ok: false, message: e instanceof ApiError ? e.message : TEST_FAILED });
      },
    );
  };

  const keepCurrent = () => {
    setChanging(false);
    change({ passphrase: '', passphraseAgain: '' });
    if (failure?.field === 'passphrase') setFailure(null);
  };

  const differ = draft.passphrase !== draft.passphraseAgain;

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (saving || differ) return;
    setSaving(true);
    setFailure(null);
    backupsApi.saveSettings(toSettingsRequest(draft)).then(
      (written) => {
        setSaving(false);
        setEdits({});
        setChanging(false);
        onUpdated(written);
      },
      (e: unknown) => {
        setSaving(false);
        failed(e, SAVE_FAILED);
      },
    );
  };

  // A field that isn't on the page can't show its error, so Save does.
  const onPage: Record<BackupField, boolean> = {
    provider: true,
    bucket: draft.provider === 's3',
    region: draft.provider === 's3',
    endpointUrl: draft.provider === 's3',
    prefix: draft.provider === 's3',
    accessKeyId: draft.provider === 's3',
    secretKey: draft.provider === 's3',
    folderPath: draft.provider === 'folder',
    cron: true,
    keepCount: true,
    passphrase: mode !== 'saved',
  };
  const fieldError =
    failure?.field && onPage[failure.field]
      ? { field: failure.field, message: failure.message }
      : null;

  return (
    <form ref={form} noValidate onSubmit={save} className="grid min-w-0 gap-4">
      <DestinationCard
        draft={draft}
        onChange={change}
        error={fieldError}
        secretPlaceholder={
          hasSecretKey
            ? 'Saved. Type to replace it.'
            : unreadable && view.settings.accessKeyId
              ? 'Enter it again'
              : undefined
        }
        testing={testing}
        result={result}
        onTest={test}
      />
      <ScheduleCard
        draft={draft}
        onChange={change}
        error={fieldError}
        schedule={schedule}
        audio={view.audio}
      />
      <PassphraseCard
        draft={draft}
        onChange={change}
        error={fieldError}
        generation={generation}
        mode={mode}
        onStartChange={() => setChanging(true)}
        onKeepCurrent={keepCurrent}
      />
      <SaveRow
        text={unsaved ? 'Unsaved changes' : (savedLabel ?? 'Not saved yet')}
        error={failure && !fieldError ? failure.message : null}
        disabled={saving || differ}
      />
    </form>
  );
}
