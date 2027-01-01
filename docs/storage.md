# Recording audio storage

By default, recording audio is kept in a folder on the server’s disk (`SCRIBEWORKS_BLOB_PATH`, default `/data/blobs`). Nothing else is required for a normal install.

To store audio in an S3-compatible bucket instead, set `SCRIBEWORKS_BLOB_S3_CONNECTION`. The bucket must already exist; the app does not create it.

The built-in [backups](backups.md) copy audio that is in the folder. They never copy audio that is in S3, so protect that bucket yourself, for example with versioning.

## `SCRIBEWORKS_BLOB_S3_CONNECTION`

A semicolon-separated list of `key=value` settings (keys are case-insensitive):

| Key | Required | Meaning |
|-----|----------|---------|
| `bucket` | Yes | Bucket name. |
| `serviceUrl` | One of `serviceUrl` or `region` | Base URL of an S3-compatible service, e.g. `http://rustfs:9000`. |
| `region` | One of `serviceUrl` or `region` | AWS region, e.g. `ap-southeast-1`. |
| `accessKey` | With `secretKey`, or neither | Access key id. Omit both to use the AWS SDK default credential chain (IAM role, environment variables, shared profile). |
| `secretKey` | With `accessKey`, or neither | Secret access key. Never logged. |
| `forcePathStyle` | No | `true` or `false`. Use `true` for many self-hosted S3-compatible services. Default `false`. A key with no value (for example `forcePathStyle=` or only spaces after `=`) is omitted and leaves the default. |
| `prefix` | No | String prepended to every object key. |
| `anonymous` | No | `true` sends unsigned requests, for a service that identifies the caller itself. Cannot be combined with `accessKey` / `secretKey`. Like other booleans, a key with no value is omitted and leaves the default `false`. |

An unknown key, a missing `bucket`, a bad boolean, or other parse errors stop startup with a message that names `SCRIBEWORKS_BLOB_S3_CONNECTION`. At startup the app logs a safe description of the connection (without the secret key) and checks that the bucket exists and can be reached.

### AWS example

```bash
SCRIBEWORKS_BLOB_S3_CONNECTION="bucket=my-scribeworks-audio;region=ap-southeast-1"
```

Use an IAM role or environment/profile credentials on the host; do not put keys in the connection string when the SDK can pick them up automatically.

### Self-hosted S3-compatible example (e.g. RustFS, MinIO)

```bash
SCRIBEWORKS_BLOB_S3_CONNECTION="bucket=scribeworks;serviceUrl=https://s3.example.internal;accessKey=scribeworks;secretKey=***;forcePathStyle=true"
```

Replace the URL, bucket name, and keys with your deployment.

### Anonymous mode

```bash
SCRIBEWORKS_BLOB_S3_CONNECTION="bucket=scribeworks;serviceUrl=http://s3.example.internal;forcePathStyle=true;anonymous=true"
```

## Local disk for uploads and speaker detection

Uploads and speaker detection need a writable temp area on the server, even when blobs live in S3:

- **Uploads:** the HTTP request body may not be seekable and has no known length, so audio is copied to a temp file, then uploaded with a known length. Failed uploads leave the previous object untouched.
- **Speaker detection:** ffmpeg and related tools need a file path, so the store may download a blob to a temp file that is removed when the copy is disposed.

Ensure the container or VM has enough ephemeral disk for peak upload size and concurrent jobs.

## Speech models in the bucket

When the store is S3, the server also keeps the speech models it downloads for server transcription in the same bucket, under `models/` (after `prefix`, if you set one), so several instances fetch each model from Hugging Face once. These are copies of public model files, not recordings. Removing a model in Settings › Transcription deletes them. The bucket's credentials therefore need to read, write and delete under that prefix. With the folder store there is no such copy; see [server-transcription.md](server-transcription.md#where-the-model-files-live).

## Voice-print keys in the bucket

On Postgres, when `SCRIBEWORKS_VOICE_KEYS_DIR` is not set, the keys that encrypt voice prints are kept in the same bucket, under `voice-keys/` (after `prefix`, if you set one). The credentials need to list, read and write there, and no lifecycle rule should delete those objects. The prints themselves stay in the database. See [voice-profiles.md](voice-profiles.md#where-the-keys-are).

## Default

If `SCRIBEWORKS_BLOB_S3_CONNECTION` is unset or blank, the folder store at `SCRIBEWORKS_BLOB_PATH` is used, as today.