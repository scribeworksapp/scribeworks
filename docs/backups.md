# Backups and restore

ScribeWorks backs itself up on a schedule to an S3 bucket or a folder. Each backup is encrypted with a passphrase you choose. An admin sets it up under **Settings › Backups**. Nothing is backed up until an admin has saved a destination and a passphrase.

## What a backup holds

| Database | Audio | In the backup | Left out |
|---|---|---|---|
| SQLite | Folder | Database, sign-in keys, audio | Voice prints and their keys |
| SQLite | S3 | Database, sign-in keys | Audio, voice prints and their keys |
| Postgres | Folder | Database (the sign-in keys are in it), audio | Voice prints and their keys |
| Postgres | S3 | Database (the sign-in keys are in it) | Audio, voice prints and their keys |

The database holds accounts, transcripts, summaries and settings. The sign-in keys also open the saved AI provider keys, webhook secrets and the backup's own passphrase and secret key.

**Audio in S3 is never copied.** Protect that bucket itself, for example with versioning.

These are never in a backup:

- Voice prints, and the keys that encrypt them. After a restore, people make their voice profile again.
- Speech models, which the server downloads again.
- Anything in Redis, such as events still waiting in the queue. Without Redis, the file of waiting events (`pending-events.jsonl`) is left out too.
- Environment settings, your compose file and your `.env` file. Keep your own copy of them.
- Anything that is still only on a phone.

Treat the destination like the database itself: private, and open only to people who may read the data.

## Set it up

Under **Settings › Backups**, choose **S3 bucket** or **Folder**, fill in the fields, and press **Test connection**. Then type a passphrase of at least 12 characters twice, and press **Save**. **Back up now** makes the first backup without waiting for the schedule. The first backup with audio copies every recording and can take hours.

### An S3 bucket

The bucket must exist already. Fill in:

- **Bucket**, and optionally a **Folder in the bucket** such as `scribeworks/`.
- **Region**.
- **Server address**, only for S3-compatible storage such as `https://s3.example.com`. Leave it empty for Amazon S3. Many S3-compatible servers also need **Put the bucket name in the path** ticked.
- **Access key ID** and **Secret key**. Leave both empty to use the server's own AWS sign-in (an IAM role, environment variables or a profile).

The key needs `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` and `s3:AbortMultipartUpload` on the objects, and `s3:ListBucket` on the bucket. On Amazon S3, this policy limits it to one folder (replace `my-backups` and `scribeworks/`; with no folder, use `*` in both places):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject", "s3:AbortMultipartUpload"],
      "Resource": "arn:aws:s3:::my-backups/scribeworks/*"
    },
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::my-backups",
      "Condition": { "StringLike": { "s3:prefix": "scribeworks/*" } }
    }
  ]
}
```

Add a lifecycle rule that removes unfinished multipart uploads. If the bucket has versioning, deleted objects stay as old versions, so also add a rule that removes old versions after the time you are willing to keep deleted audio.

Backups can go to the same bucket as the audio, in a folder of their own. The page warns you, because losing that bucket loses both.

### A folder

The folder is a path the server sees, such as a network share mounted into the container. With Docker Compose, add a volume to the ScribeWorks service and type the path on the right of the colon into **Folder path**:

```yaml
    volumes:
      - /mnt/share/scribeworks-backups:/mnt/share/scribeworks-backups
```

- The folder must exist. ScribeWorks never creates it, so a share that isn't mounted fails the backup instead of filling the local disk.
- The container's user, UID 1654, must be able to write to it. The backup files it writes are readable by that user only.
- Use a folder inside the share, not the mount point. When the share isn't mounted, a mount point is still there as an empty folder.
- It can't be inside the audio folder or contain it. Don't use the disk that holds your data.
- Only ScribeWorks should be able to write there. Symbolic links below the folder are refused.

If you empty the folder on purpose, or replace the drive, press **Save** again so that the next backup accepts the empty folder.

### Postgres

The image has `pg_dump` 18. Connect ScribeWorks to Postgres directly. A connection pooler in transaction mode breaks the lock that stops two backups running at once.

## Schedule and retention

A new server suggests every day at 02:00 UTC, 14 backups kept and audio included. Times are in UTC. You can pick a preset or type a cron expression with runs at least an hour apart, or switch the schedule off and use **Back up now** only. A backup that was missed while the server was stopped runs after it starts.

**Backups to keep** counts database backups. The newest complete one is always kept as well.

Audio in a folder is copied differently. Each recording is its own encrypted file, copied once, and copied again only if its audio is replaced. Removing an old database backup removes no audio. Turning **Copy audio recordings** off stops new copies and keeps the ones already made.

Because the destination holds the newest copy of each recording, restoring an old database doesn't bring back old audio. A replaced recording comes back with its new audio. If the server's clock went back between two uploads of the same recording, a restore can pick the older audio.

## Passphrases

The server keeps the passphrase, encrypted, so that scheduled backups can run. Nobody can recover it for you, and without it a backup can't be read. Write it down and keep it away from the server.

**Keep every passphrase you have ever used.** Each one has a number, shown in the history and in the file names (`g1`, `g2`). After a change, new database backups and new audio use the new passphrase. Audio that was already copied stays encrypted with the old one.

## Deleted recordings

Deleting a recording hides it. Its audio stays on the server, and its transcript stays in the database.

- **Audio in a folder:** its copy is removed from the destination at the next backup.
- **Transcript:** it stays in the database, so it is in every database backup.

## If a backup fails

The status at the top of the page says **Last backup failed** and why, and the history has the same message. Two causes need more than a fix to the destination:

- **An audio file the server can't read** fails the run and is named. Deleted recordings' copies are still removed and every other file is still copied. Until the file can be read again, older copies of replaced audio stay too.
- **`SCRIBEWORKS_VOICE_KEYS_DIR` shares a key with sign-in.** The backup would hold a voice-print key, so it is refused. See [voice profiles](voice-profiles.md#if-the-voice-print-folder-was-the-sign-in-keys-folder).

A recording whose audio file is gone doesn't fail the backup. The history says how many had no audio file.

## Restore

This gets you from a backup to a running server, on a new machine or the old one. The commands assume Docker, the Compose file from your install and an empty working folder.

### What you need

- The passphrase of the backup you restore, and every older passphrase that audio copies still use.
- Read access to the bucket or folder.
- The ScribeWorks image, at the version that made the backup or newer.
- Your compose file and environment settings. With Postgres, a server at least as new as the old one and a user that can create a database.
- A new, empty place for later backups (step 8).
- Installed on the machine: Docker with Compose, `sqlite3` for a SQLite server, and for S3 the AWS CLI, signed in with a key that can read the bucket.

Set these once in the shell you restore from. `docker volume ls` shows the name of your data volume, which is the compose project's name, an underscore and the volume's name. On a new machine, run `docker compose up --no-start` first to create it.

```sh
IMAGE=ghcr.io/scribeworksapp/scribeworks:latest
DATA_VOLUME=scribeworks_scribeworks-data
docker volume inspect "$DATA_VOLUME"
```

The last command must find the volume. A misspelled name would otherwise create a new one, and the restore would land there. An image from before backups existed ignores `decrypt-backup` and `restore-blobs` and starts a server instead. If you see the server's log, stop it and use a newer image.

### 1. Stop the server

```sh
docker compose stop
```

With Postgres, stop only ScribeWorks: `docker compose stop <the ScribeWorks service>`.

### 2. Download the whole destination

Keep the folders as they are. They tell the restore which copy of a recording is the newest.

For S3, with your bucket, folder and, for S3-compatible storage, server address (leave out `--endpoint-url` on Amazon S3):

```sh
aws s3 sync s3://my-backups/scribeworks/ backup/ --endpoint-url https://s3.example.com
```

For a folder:

```sh
mkdir -p backup
sudo cp -r /mnt/share/scribeworks-backups/. backup/
sudo chown -R "$(id -u):$(id -g)" backup
```

Then, for either, let the container read the downloaded files (they are encrypted):

```sh
chmod -R a+rX backup
ls backup/database
```

A name looks like `scribeworks-20270101T020000Z-1a2b3c4d-g1.tar.slbk`. The time is UTC, so the last name is the newest. `g1` is the passphrase number. `.tar` is a SQLite backup and `.dump` is a Postgres one.

### 3. Decrypt the database backup

Type the passphrase. Run this line on its own, so that a pasted next line can't be taken for the passphrase:

```sh
IFS= read -rs SCRIBEWORKS_BACKUP_PASSPHRASE && export SCRIBEWORKS_BACKUP_PASSPHRASE
```

Then:

```sh
mkdir -p restore
```

Use the file name you picked. **SQLite:**

```sh
BACKUP=scribeworks-20270101T020000Z-1a2b3c4d-g1.tar.slbk
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -e SCRIBEWORKS_BACKUP_PASSPHRASE $IMAGE \
  decrypt-backup --in /work/backup/database/$BACKUP --out /work/restore/backup.tar
tar -xf restore/backup.tar -C restore
```

You get `restore/database.sqlite` and `restore/folders/keys/`, the sign-in keys.

**Postgres:**

```sh
BACKUP=scribeworks-20270101T020000Z-1a2b3c4d-g1.dump.slbk
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -e SCRIBEWORKS_BACKUP_PASSPHRASE $IMAGE \
  decrypt-backup --in /work/backup/database/$BACKUP --out /work/restore/database.dump
```

A wrong passphrase and a damaged file give the same message. Check the `g` number, or delete the downloaded file and fetch it again (`aws s3 sync` can skip a damaged file of the same size). The command never overwrites a file.

### 4. SQLite: switch the schedule off and put the database in place

Switch the schedule off **before the server starts**. Otherwise it can start a backup into the old destination within seconds.

```sh
sqlite3 restore/database.sqlite "PRAGMA integrity_check"
sqlite3 restore/database.sqlite 'UPDATE "BackupSettings" SET "Enabled" = 0'
sqlite3 restore/database.sqlite "PRAGMA journal_mode=WAL"
```

The first command prints `ok` and the last prints `wal`. The copy in a backup isn't in WAL mode, and a server running on it would make writes wait during every later backup.

Then copy the database and the sign-in keys into the data volume. Any old database and keys are moved into a folder named `old-<time>` first, so that an old `-wal` file can't be replayed into the restored database.

```sh
docker run --rm --user 0 --entrypoint sh -v "$DATA_VOLUME:/data" -v "$PWD/restore:/restore:ro" $IMAGE -c '
  set -e
  old=/data/old-$(date -u +%Y%m%d-%H%M%S)
  mkdir "$old"
  for f in /data/scribe-works.db*; do if [ -e "$f" ]; then mv "$f" "$old"/; fi; done
  cp /restore/database.sqlite /data/scribe-works.db
  mkdir /data/scribe-works.db-keys
  cp /restore/folders/keys/*.xml /data/scribe-works.db-keys/
  chown -R 1654:1654 /data/scribe-works.db /data/scribe-works.db-keys "$old"'
```

If you set `SCRIBEWORKS_DB_PATH`, use that path: the keys go in a folder with the database's path plus `-keys`.

### 5. Postgres: restore and switch the schedule off

Restore into a new, empty database, as the user ScribeWorks connects with. Start only the database first. Starting ScribeWorks now would create its tables, and the restore would fail.

```sh
docker compose up -d postgres
```

Here `postgres` is the name of the database service in your compose file. `DB_NETWORK` is the Docker network the database is on. For a database outside Docker, skip the command above and leave out `--network "$DB_NETWORK"`. Set `DB_SCHEMA` to the schema in your connection string's `Search Path`, if it has one. If the old database still exists, set `DB_NAME` to a new name.

```sh
DB_NETWORK=scribeworks_default
DB_NAME=scribeworks
DB_SCHEMA=public
export PGHOST=postgres PGUSER=scribeworks
```

```sh
IFS= read -rs PGPASSWORD && export PGPASSWORD
```

```sh
pg() {
  tool=$1; shift
  docker run --rm --network "$DB_NETWORK" --user "$(id -u):$(id -g)" -e PGHOST -e PGUSER -e PGPASSWORD \
    -v "$PWD/restore:/restore:ro" --entrypoint "$tool" $IMAGE "$@"
}
until pg pg_isready; do sleep 2; done
pg createdb "$DB_NAME"
pg psql -d "$DB_NAME" -Atc "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')"
```

An "already exists" error from `createdb` is fine when the last command prints `0` (a new Postgres container creates the database itself). With any other number, stop, set `DB_NAME` to a new name and run the block again. If it is still waiting for Postgres after about a minute, press Ctrl+C and check `DB_NETWORK`, `PGHOST` and the image name.

Then restore, and switch the schedule off:

```sh
pg pg_restore --no-owner --no-privileges --exit-on-error -d "$DB_NAME" /restore/database.dump &&
  pg psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -c "UPDATE $DB_SCHEMA.\"BackupSettings\" SET \"Enabled\" = false"
```

It prints `UPDATE 1` when the restore worked and the schedule is off. If only the `UPDATE` fails, `DB_SCHEMA` is wrong: correct it and run that last line again without the restore. This must happen **before ScribeWorks starts**. Then point `SCRIBEWORKS_DB_CONNECTION` at this database.

### 6. Put the audio back

Skip this step if there is no `backup/versioned/` folder: no audio was ever copied. Skip it too if the server now keeps audio in S3, which it doesn't read from this folder. Run it even if **Copy audio recordings** is off now, because copies made while it was on are kept.

```sh
docker run --rm --user 1654:1654 -v "$PWD/backup:/backup:ro" -v "$DATA_VOLUME:/data" \
  -e SCRIBEWORKS_BACKUP_PASSPHRASE $IMAGE restore-blobs --in /backup
```

It writes to `/data/blobs`. If you set `SCRIBEWORKS_BLOB_PATH`, mount that folder and pass `-e SCRIBEWORKS_BLOB_PATH=...` too. Recordings already in the folder are skipped. A run that worked ends with a line like this and exit code 0:

```
Restored 2, skipped 0 (already in the store; not checked for being older), failed 0.
```

**If you changed the passphrase**, run the same command once for each passphrase, in any order, setting `SCRIBEWORKS_BACKUP_PASSPHRASE` again each time. Every one of those runs counts the files of the other passphrases as failed and **exits with 1**, also when everything went as expected. To tell that from a real failure, look at the path on each failed line: it contains the passphrase number, such as `versioned/g2/`. A line with another number is expected. A line with the number of the passphrase you are using is a real failure: delete that file, download it again and rerun. The exception is a line that says `not restored, because the newer copy ... failed`: it clears once you have run the newer copy's passphrase. You are done when every number has had its run.

### 7. Start the server and check

```sh
docker compose up -d
```

Sign in, open a few recordings and play one. Then open **Settings › Backups**:

- The schedule is off.
- The status says **Last backup failed**, with "The server stopped during this backup." or, after about a minute, "Abandoned: the instance running it stopped." That is the run that made the backup you restored: it was still going when the database was copied.
- If it says **Save the settings again**, the sign-in keys weren't restored. Enter the passphrase and secret key again.

What to expect in the data:

- **Recordings deleted since the backup was made come back** and have to be deleted again. With audio in a folder, if a later backup ran after the delete, they come back without audio: the transcript is there and the audio won't play.
- Recordings made after the backup are not in the restored database.
- The passphrase is the one that was current when the backup was made.
- People make their voice profile again.

### 8. Move backups to a new place

Do this after every restore, even of the newest backup. The old destination already holds file versions and passphrase numbers that the restored server would use again.

1. Make a new, empty destination: another folder in the bucket, another bucket or another folder. It must not be inside the old one. With S3, use something like `second-scribeworks/`, and allow it in the key's policy first. If the old backups have no folder in their bucket, every folder there is inside them, so use another bucket.
2. Under **Settings › Backups**, set it, switch the schedule on, press **Save**, then **Back up now**.
3. Wait until that run says **Succeeded**. If the history says that some recordings had no audio file, they may be deleted ones that came back, or audio that failed to restore. Find out which before you delete the old destination.
4. Keep the old destination until you are sure you have everything. Then delete it by hand, never a destination that holds the new one: ScribeWorks no longer prunes it, and it still holds deleted audio and the backups you restored from.

Last, remove the downloaded and unencrypted copies and the passwords from your shell:

```sh
unset SCRIBEWORKS_BACKUP_PASSPHRASE PGPASSWORD
rm -r restore backup
```

On SQLite, step 4 left the old database and keys in `old-<time>` in the data volume, and they can hold voice prints with their keys. Remove that folder within 35 days. The same goes for an old Postgres database you kept. This removes the folder:

```sh
docker run --rm --user 0 --entrypoint sh -v "$DATA_VOLUME:/data" $IMAGE -c 'rm -rf /data/old-*'
```
