import type { BackupProvider, BackupTestView } from '../../../api/backupsTypes';
import { Field } from './Field';
import type { Draft, DraftChange, FieldError } from './settingsDraft';

const PROVIDERS: { value: BackupProvider; label: string }[] = [
  { value: 's3', label: 'S3 bucket' },
  { value: 'folder', label: 'Folder' },
];

type Props = {
  draft: Draft;
  onChange: DraftChange;
  error: FieldError | null;
  // What the empty secret key box says about the saved one.
  secretPlaceholder: string | undefined;
  testing: boolean;
  result: BackupTestView | null;
  onTest: () => void;
};

// Where backups go, and a test of what is typed.
export function DestinationCard(props: Props) {
  const { draft, onChange, error, secretPlaceholder, testing, result, onTest } = props;
  const errorOf = (field: FieldError['field']) =>
    error?.field === field ? error.message : undefined;
  const text = (name: 'bucket' | 'region' | 'endpointUrl' | 'prefix' | 'accessKeyId') => ({
    name,
    value: draft[name],
    error: errorOf(name),
    onChange: (e: { target: { value: string } }) => onChange({ [name]: e.target.value }),
  });

  return (
    <section
      aria-labelledby="backups-destination-title"
      className="panel grid min-w-0 gap-3 p-4 text-meta"
    >
      <h3 id="backups-destination-title" className="text-base font-bold text-ink">
        Where backups go
      </h3>
      <div role="radiogroup" aria-labelledby="backups-destination-title" className="grid gap-1">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {PROVIDERS.map(({ value, label }) => (
            <label
              key={value}
              className={`flex items-center gap-1.5 font-bold ${draft.provider === value ? 'text-ink' : 'text-ink-muted'}`}
            >
              <input
                type="radio"
                name="provider"
                className="accent-ink"
                checked={draft.provider === value}
                onChange={() => onChange({ provider: value })}
              />
              {label}
            </label>
          ))}
        </div>
        {errorOf('provider') && (
          <p role="alert" className="text-danger">
            {errorOf('provider')}
          </p>
        )}
      </div>
      {draft.provider === 's3' ? (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @min-[640px]:grid-cols-2">
            <Field label="Bucket" hint="The bucket must exist already." {...text('bucket')} />
            <Field label="Folder in the bucket" hint="Optional." {...text('prefix')} />
            <Field label="Region" {...text('region')} />
            <Field
              label="Server address"
              hint="Only for S3-compatible storage. Leave empty for Amazon S3."
              placeholder="https://s3.example.com"
              {...text('endpointUrl')}
            />
            <Field label="Access key ID" {...text('accessKeyId')} />
            <Field
              label="Secret key"
              name="secretKey"
              type="password"
              autoComplete="new-password"
              hint="Leave both keys empty to use the server's own AWS sign-in."
              placeholder={secretPlaceholder}
              value={draft.secretKey}
              error={errorOf('secretKey')}
              onChange={(e) => onChange({ secretKey: e.target.value })}
            />
          </div>
          <label className="flex items-start gap-2 text-ink">
            <input
              type="checkbox"
              className="brand-checkbox"
              checked={draft.forcePathStyle}
              onChange={(e) => onChange({ forcePathStyle: e.target.checked })}
            />
            <span>
              Put the bucket name in the path{' '}
              <span className="text-ink-muted">(many S3-compatible servers need this)</span>
            </span>
          </label>
        </>
      ) : (
        <Field
          label="Folder path"
          name="folderPath"
          mono
          placeholder="/mnt/share/scribeworks-backups"
          hint="A folder the server can reach, such as a mounted network share. Use a folder inside the share, not the mount point, and never the disk that holds your data."
          value={draft.folderPath}
          error={errorOf('folderPath')}
          onChange={(e) => onChange({ folderPath: e.target.value })}
        />
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className="btn-ghost" disabled={testing} onClick={onTest}>
          Test connection
        </button>
        <p
          role="status"
          className={`min-w-0 break-words ${result?.ok ? 'text-ok' : 'text-danger'}`}
        >
          {result?.message}
        </p>
      </div>
    </section>
  );
}
