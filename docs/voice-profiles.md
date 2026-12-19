# Voice profiles

A voice profile lets ScribeWorks put a person's own name on their own voice in their own recordings. This page is for
whoever runs the server. It covers what the feature does, the switch, where the encryption keys live, how long prints
are kept, what is stored, and four templates you can adapt: a retention and destruction policy, a notice for other
people in recordings, a data protection impact assessment (DPIA) outline, and the consent text people sign.

A voice print is biometric data in many places. Read [Voice profiles and the
law](https://docs.scribeworks.app/admin/voice-profiles-law/) before you turn the feature on, and ask your own adviser
if you are unsure which rules apply to you.

## What a voice profile is for

A voice profile is a voice print: a set of numbers the speaker model makes from about 30 seconds of someone reading
three short passages. It is not a recording. ScribeWorks uses it for two things only:

- **Server matching.** After a recording's speakers are found, the server compares each speaker with the recording
  owner's own print. A close match names the unnamed speaker with the owner's name and marks it Matched. A weaker one
  shows "Is this you?". Only the owner sees this state; people a recording is shared with never do.
- **The owner's own phones.** A phone signed in as that person downloads their print and uses it to mark which of the
  speakers it found is probably them, as a dashed You mark.

Only the recording owner's own profile is ever compared, and only against speakers in that person's own recordings.
Nobody else's print is compared with anything. The only thing ScribeWorks works out from a voice is whether it sounds like the
person who made the profile. A match never renames a speaker someone named by hand. A profile never updates itself from
later recordings: to change it, the person makes it again.

## The switch

Voice profiles are off on a new server and stay off after an upgrade. An admin turns them on under Settings › Voice
profiles.

- **Turning on** needs the address of your published retention policy (see [the first template](#template-1-retention-and-destruction-policy)),
  and every box in the operator checklist ticked. Both are logged. On Postgres it also needs an S3 bucket or a key folder
  (see [Where the keys are](#where-the-keys-are)), or the switch refuses with `voice_keys_missing` (HTTP 409).
- **Changing the policy address while on** makes everyone sign the consent again. A profile whose consent named the old
  address stops matching, and phones stop using their copy, until the person signs and makes the profile again. The admin
  ticks the checklist again to save the new address and sees a count of the people affected first.
- **Turning off** needs the word `DELETE` typed. It is not a pause. Every print is hard-deleted: on the server at once,
  and on each phone at its next sync.
- **What admins see** is how many people have a profile, the switch with its address and checklist, the unused-months
  setting, and, when stored prints can't be read, a count of them. Admins never see who has a profile.

## Where the keys are

Prints are encrypted with ASP.NET Core data protection, using their own key ring, kept apart from the sign-in keys. The
ring is in a folder or an S3 bucket. It is never the database, on either provider.

- If `SCRIBEWORKS_VOICE_KEYS_DIR` is set, the ring is in that folder. Mount it as a volume. This wins over the bucket.
- If it is not set and you use Postgres with an S3 audio store (`SCRIBEWORKS_BLOB_S3_CONNECTION`, see
  [storage.md](storage.md)), the ring is in that bucket under `voice-keys/`, after your connection's `prefix`. There is
  nothing else to set, and the server needs no lasting disk for it.
- If it is not set and you use SQLite, the ring is in `voice-prints` inside the existing keys folder, that is
  `<db-path>-keys/voice-prints`. With the default database path that is under `/data`. Adding a bucket doesn't move it.
- On Postgres with neither setting, there is no key ring. The switch refuses to turn on, and the admin page says which
  settings to choose from. It refuses in the same way when the bucket can't be used, and the server log has the error.

Rules for the bucket:

- **The credentials need to list, read and write under `voice-keys/`.** The server adds a new key about every 90 days and
  keeps the old ones, because older prints still need them.
- **Don't let a lifecycle rule expire `voice-keys/`.** A print can't be read once its key is gone.
- **The keys are stored as they are.** Anyone who can read the bucket can read them, so keep it private and turn on the
  store's own encryption if it has one. The prints are in the database, so a copy of the bucket alone holds no print, and
  a copy of the database alone holds no key.
- **Several instances share the ring** when they use the same bucket and `prefix`.

Rules for the folder:

- **Several instances on one Postgres database must mount the same folder.** Otherwise one instance can't read a print
  another instance wrote.
- **Back the folder up apart from the database.** Then a database backup alone holds no key, on either provider. That
  protects the prints in a stolen database dump. It is not a promise about anything else: whoever has both the database
  and the folder can read the prints.
- **On SQLite, the default folder sits on the `/data` volume**, so a backup of the whole volume holds the prints and
  their keys together. To split them, give the keys a volume of their own:

  ```yaml
  services:
    scribe-works:
      environment:
        SCRIBEWORKS_VOICE_KEYS_DIR: /voice-keys
      volumes:
        - scribe-works-data:/data
        - scribe-works-voice-keys:/voice-keys

  volumes:
    scribe-works-data:
    scribe-works-voice-keys:
  ```

**Moving the ring.** Choose the place before anyone makes a profile. The server doesn't copy keys, so prints made under one
folder or bucket can't be read from another. Either copy the `key-*.xml` files across while the server is stopped, or turn
the feature off first, which deletes the prints.

**If the keys are lost**, stored prints can't be read again. Each affected person's page says "The server can't read
your voice profile any more, so make it again." Matching skips the print, phones drop their copy, and the admin page
shows how many prints can't be read. Turning the switch off deletes the unreadable rows.

The sign-in keys are a separate ring, described in [database.md](database.md). Stored AI provider keys have their own
ring too; see [ai-models.md](ai-models.md).

## Retention

- **Unused time.** A print is deleted 12 months after its owner was last seen. An admin can set this from 1 to 24
  months. The person's own page shows the date.
- **What counts as seen.** Any sign-in by any route (Google, an identity proxy or a password), opening the web app while
  signed in, a phone's session refresh, and calls an MCP client makes for the person. It counts only for an approved
  account, and it is written at most once a day. Starting the server does not count.
- **Deleted at once** when the person presses Delete, when an admin turns the switch off, and when an admin rejects or
  deactivates the account.
- **Unfinished enrolment.** Parts of a passage that were uploaded but never turned into a profile are deleted after 30
  minutes.
- **Phones.** A phone drops its copy on sign-out, when the device is removed, and after 30 days without a sync. The
  print sits in the phone's secure storage and is excluded from cloud backup. An iPhone keeps secure-storage items when
  an app is removed, so the app deletes a leftover print the first time it opens after a reinstall. In short: sign-out,
  device removal, a 30-day gap or reopening a reinstalled app removes the print from the phone. Removing the app alone
  does not do it.
- **No warning** is sent before the 12-month deletion in this version.
- **Backups.** Deleting a print does not reach into backups. Purge any backup that holds prints within 35 days.

## What is stored, and where

| What | Where | How long |
| --- | --- | --- |
| The voice print | The server, encrypted with the voice-print key ring; and the owner's own phones, in secure storage | Under [Retention](#retention) |
| The consent record: who, when, the consent text's version and hash, the language, the policy address and the device | The server's database | Kept after the print is gone. The person can download it |
| Audit events: consent given, profile made, deleted, switch changed | The server's database | Kept. An event never holds a print |
| Per speaker on a recording: match state (Matched or "Is this you?"), the score and the model id | The server's database, on the speaker | With the recording |

Enrolment audio is never kept. Each passage part is decoded, checked, turned into numbers and deleted at once. The
per-speaker voices the server compares during matching live in memory for one run and are not written to disk, logs or
the database. Scores for speakers that did not match are dropped.

A print never appears in an API response other than the owner's own phone download, and never in an export, the admin
page, a log, a webhook, an MCP tool or an AI prompt. A name given by a match does not raise a `speakers.named` webhook,
because that would show who has a profile. Only a hand rename does.

## What leaves the phone

Only the phone's pick of its owner: `{ number, score, modelSha }`, the speaker number the phone chose, its score and the
model's sha256. Never a vector, never a per-line label. The server checks that speaker again when it has the audio.
Without the audio, the hint shows as "Is this you?" and never as Matched. See [speakers-on-phone.md](speakers-on-phone.md).

## Operator checklist

The admin page asks you to tick its checklist before the switch turns on, and again when you change the policy
address. The templates below help with it: a published retention policy (the first), a notice for
other people in recordings (the second) and an impact assessment where your law asks for one (the third). The boxes on the
page itself have the exact wording.

## Templates

Each template has fill-in fields in `[brackets]`. They are starting points, not legal advice. Replace every bracket and
delete what doesn't apply.

### Template 1: Retention and destruction policy

Publish this at a public address and enter that address on the admin page.

> **Voice profile retention and destruction policy — [organisation name]**
>
> Last updated: [date]. Contact: [privacy contact email].
>
> **What we keep.** If you choose to make a voice profile in ScribeWorks, we keep one voice print for you, a record of your
> consent, and a log of when the profile was made or deleted. We do not keep the sample audio you read to make the print.
>
> **Why.** Only to label you in your own recordings. We do not use it to identify you in other people's recordings, to sign
> you in, or to learn anything else about you, and we do not sell or share it with [recipients, or "anyone"].
>
> **How long.** Until you delete it, or [number] months after you last used ScribeWorks, whichever comes first. We delete
> it at once if your account is removed or we turn the feature off.
>
> **How we delete.** Prints are deleted from the server database and from your phones. Backups that hold a print are
> purged within [number, at most 35] days.
>
> **Where it is kept.** On [server location and operator], encrypted, with the key kept in [key location] apart from the
> database.
>
> **Your choices.** You can delete your profile at any time in Settings › Voice profile, or ask [privacy contact email].
> You can make a profile again whenever you like.

### Template 2: Notice for other people in recordings

A voice profile only ever compares a speaker with the recording owner's own print, but other people's voices are in
those recordings and may be processed in the comparison. Give this to people you record, or put it where you tell them
a recording is being made.

> **About this recording — [organisation name]**
>
> This conversation may be recorded and transcribed using ScribeWorks. The person recording has a voice profile feature
> that can recognise their own voice in the recording, so the transcript can show their name.
>
> It does not make a voice print of you and does not keep anything about how your voice sounds. Each voice in the
> recording is compared with the recording owner's profile only to decide which voice is theirs, and the result for
> other voices is thrown away. [If true: The recording itself is kept for [period] and stored on [location].]
>
> Questions, or want a recording deleted: [privacy contact email].

### Template 3: DPIA outline

Fill each heading for your own setting.

> **Data protection impact assessment: ScribeWorks voice profiles**
>
> 1. **Description of the processing.** Voice prints made from a short read-aloud sample, used to label the owner in
>    their own recordings on [server and phones]. Controller: [name]. Processor, if any: [name]. Systems: [server
>    location], [key folder or bucket location].
> 2. **Lawful basis and consent.** Explicit consent, given by ticking and typing a full name, recorded with the consent
>    text version and hash. Basis for any other processing: [basis]. Consent is withdrawn by deleting the profile.
> 3. **Who is affected.** [number] people who made a profile. Other people whose voices are in their recordings: [groups].
> 4. **Necessity and proportion.** The purpose is labelling. Alternatives considered: [for example, naming speakers by
>    hand]. Data kept to the minimum: one print per person, no enrolment audio.
> 5. **Risks.** [Unauthorised access to prints or keys; loss of the keys; a wrong match naming the wrong person;
>    keeping prints longer than needed; recordings of people who did not expect it.] Likelihood and severity: [rating].
> 6. **Measures.** Encryption with keys kept apart from the database; matching only the owner's own
>    print in their own recordings; no print in exports, logs, webhooks, MCP or prompts; retention of [number] months
>    unused; delete on request; audit log; admins see counts only.
> 7. **Retention and deletion.** As in the retention policy at [address]. Backups purged within [number] days.
> 8. **Consultation and sign-off.** Consulted: [people]. Reviewed by [name] on [date]. Next review: [date].

### Template 4: Consent text, version 1

This is what ScribeWorks shows today, word for word, so your own paperwork can refer to it. The text lives in
`VoiceConsentText` in the source and is not editable on the admin page. Any change to a word is a new version and
everyone signs again. `[server name]` is the name of your server and `[number of months]` is your unused-months setting
("1 month" or "[n] months"). The page also shows your policy address and a link to the law page.

> **Create your voice profile**
>
> ScribeWorks will make a voice print from a short sample of your voice. A voice print is a biometric identifier: a set of numbers that describes how you sound, not a recording.
>
> What it's for: only to label you in your own transcripts. It's never used to sign you in or to recognise you in other people's recordings, and it's never sold or shared.
>
> Where it's kept: on [server name] and on your phones signed in to it. The sample audio is deleted as soon as the print is made.
>
> How long: until you delete it, or [number of months] after you last sign in.
>
> How to delete it: Settings › Voice profile › Delete, on the web or a phone. It's removed from the server at once and from your phones at their next sync.
>
> [ ] I agree to ScribeWorks making and keeping my voice print as described
>
> Type your full name to sign
>
> [Sign and create my profile]

## Related pages

- [Voice profiles and the law](https://docs.scribeworks.app/admin/voice-profiles-law/)
- [database.md](database.md): the database, migrations and the sign-in keys
- [storage.md](storage.md): where audio is kept
- [speakers-on-phone.md](speakers-on-phone.md): what the phone finds and sends
