import { useEffect, useRef, useState, type FormEvent } from 'react';
import { backupsApi } from '../../../api/backups';
import type {
  BackupField,
  BackupProvider,
  BackupTestView,
  BackupsView,
} from '../../../api/backupsTypes';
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

// The fields a 400 can name that only one destination has.
const FIELDS_OF: Record<BackupProvider, BackupField[]> = {
  s3: ['bucket', 'region', 'endpointUrl', 'prefix', 'accessKeyId', 'secretKey'],
  folder: ['folderPath'],
};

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

  // Where the focus goes once a change of passphrase mode is on the page.
  const focusNext = useRef<string | null>(null);
  // What had the focus when Save was pressed. The form is off while it saves, which drops the focus.
  const beforeSave = useRef<Element | null>(null);

  useEffect(() => {
    if (focusNext.current) form.current?.querySelector<HTMLElement>(focusNext.current)?.focus();
    focusNext.current = null;
  }, [changing]);

  useEffect(() => {
    if (saving) return;
    const was = beforeSave.current;
    beforeSave.current = null;
    const refused = failure?.field
      ? form.current?.querySelector<HTMLElement>(
          failure.field === 'provider'
            ? 'input[name="provider"]:checked'
            : `input[name="${failure.field}"]`,
        )
      : null;
    if (refused) refused.focus();
    else if (was instanceof HTMLElement)
      (was.isConnected
        ? was
        : form.current?.querySelector<HTMLElement>('button[type="submit"]')
      )?.focus();
  }, [saving, failure]);

  const change: DraftChange = (patch) => {
    const keys = Object.keys(patch) as (keyof Draft)[];
    setEdits((before) => {
      const next: Partial<Draft> = { ...before, ...patch };
      for (const key of keys) if (next[key] === saved[key]) delete next[key];
      return next;
    });
    // An error goes when its field is typed in, or when its destination is left.
    const left =
      patch.provider && patch.provider !== draft.provider ? FIELDS_OF[draft.provider] : [];
    if (failure?.field && ([...keys, ...left] as string[]).includes(failure.field))
      setFailure(null);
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

  const startChange = () => {
    focusNext.current = 'input[name="passphrase"]';
    setChanging(true);
  };

  const keepCurrent = () => {
    focusNext.current = '[data-change-passphrase]';
    setChanging(false);
    change({ passphrase: '', passphraseAgain: '' });
    if (failure?.field === 'passphrase') setFailure(null);
  };

  const differ = draft.passphrase !== draft.passphraseAgain;

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (saving || differ) return;
    beforeSave.current = document.activeElement;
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
      {/* Off while a save runs, so nothing typed meanwhile is lost to the answer. */}
      <fieldset disabled={saving} className="contents">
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
          onStartChange={startChange}
          onKeepCurrent={keepCurrent}
        />
      </fieldset>
      <SaveRow
        text={saving ? 'Saving…' : unsaved ? 'Unsaved changes' : (savedLabel ?? 'Not saved yet')}
        error={failure && !fieldError ? failure.message : null}
        disabled={saving || differ}
      />
    </form>
  );
}
