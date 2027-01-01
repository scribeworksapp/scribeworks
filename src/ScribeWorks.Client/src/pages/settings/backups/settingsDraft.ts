import type {
  BackupField,
  BackupSettingsRequest,
  BackupSettingsView,
  BackupTestRequest,
} from '../../../api/backupsTypes';

// What the form holds, as typed. The two secrets start empty: the server never sends them.
export type Draft = Omit<
  BackupSettingsView,
  | 'bucket'
  | 'region'
  | 'endpointUrl'
  | 'prefix'
  | 'accessKeyId'
  | 'folderPath'
  | 'keepCount'
  | 'hasSecretKey'
  | 'passphraseGeneration'
  | 'savedLabel'
> & {
  bucket: string;
  region: string;
  endpointUrl: string;
  prefix: string;
  accessKeyId: string;
  folderPath: string;
  keepCount: string;
  secretKey: string;
  passphrase: string;
  passphraseAgain: string;
};
export type DraftChange = (patch: Partial<Draft>) => void;

export type FieldError = { field: BackupField; message: string };

export function toDraft(saved: BackupSettingsView): Draft {
  return {
    enabled: saved.enabled,
    provider: saved.provider,
    bucket: saved.bucket ?? '',
    region: saved.region ?? '',
    endpointUrl: saved.endpointUrl ?? '',
    prefix: saved.prefix ?? '',
    forcePathStyle: saved.forcePathStyle,
    accessKeyId: saved.accessKeyId ?? '',
    folderPath: saved.folderPath ?? '',
    cron: saved.cron,
    keepCount: String(saved.keepCount),
    includeAudio: saved.includeAudio,
    secretKey: '',
    passphrase: '',
    passphraseAgain: '',
  };
}

const orNull = (typed: string) => (typed.trim() === '' ? null : typed);

// Anything but a whole number the server can read goes as null, so that it is refused under its own field.
function wholeNumber(typed: string): number | null {
  const value = Number(typed);
  return orNull(typed) !== null && Number.isInteger(value) && Math.abs(value) < 2 ** 31
    ? value
    : null;
}

// The fields of the destination that isn't chosen are sent as null, and so is an empty field.
export function toTestRequest(draft: Draft): BackupTestRequest {
  const s3 = draft.provider === 's3';
  const ofS3 = (typed: string) => (s3 ? orNull(typed) : null);
  return {
    provider: draft.provider,
    bucket: ofS3(draft.bucket),
    region: ofS3(draft.region),
    endpointUrl: ofS3(draft.endpointUrl),
    prefix: ofS3(draft.prefix),
    forcePathStyle: s3 && draft.forcePathStyle,
    accessKeyId: ofS3(draft.accessKeyId),
    secretKey: ofS3(draft.secretKey),
    folderPath: s3 ? null : orNull(draft.folderPath),
  };
}

export function toSettingsRequest(draft: Draft): BackupSettingsRequest {
  return {
    ...toTestRequest(draft),
    enabled: draft.enabled,
    // The server reads both as optional, and names the field that is missing.
    cron: orNull(draft.cron) as string,
    keepCount: wholeNumber(draft.keepCount) as number,
    includeAudio: draft.includeAudio,
    // Spaces can be part of a passphrase.
    passphrase: draft.passphrase === '' ? null : draft.passphrase,
  };
}
