# Voice profiles

A voice profile lets ScribeWorks put a person's own name on their own voice in their own recordings. If the admin also
turns on shared matching, people who sign for it are named in recordings made by anyone on the same server. This page is
for whoever runs the server. It covers what the feature does, the switch, where the encryption keys live, how long
prints are kept, what is stored, shared matching, and the templates you can adapt: a retention and destruction policy, a
notice for other people in recordings, a data protection impact assessment (DPIA) outline, and the two consent texts
people sign. Shared matching has its own section, [Shared matching](#shared-matching), and a paragraph or an addendum in
each template.

A voice print is biometric data in many places. Read [Voice profiles and the
law](https://docs.scribeworks.app/admin/voice-profiles-law/) before you turn the feature on, and ask your own adviser
if you are unsure which rules apply to you.

## What a voice profile is for

A voice profile is a voice print: a set of numbers the speaker model makes from about 30 seconds of someone reading
three short passages. It is not a recording. ScribeWorks uses it for two things only:

- **Server matching.** After a recording's speakers are found, the server compares each speaker with the recording
  owner's own print. A close match names the unnamed speaker with the owner's name and marks it Matched. A weaker one
  shows "Is this you?", which only the owner ever sees. Other people who can open the recording see the Matched mark
  only on someone who signed for [shared matching](#shared-matching).
- **The owner's own phones.** A phone signed in as that person downloads their print and uses it to mark which of the
  speakers it found is probably them, as a dashed You mark.

With shared matching off, only the recording owner's own profile is compared, and only against speakers in that
person's own recordings. Nobody else's print is compared with anything. With shared matching on, the server also
compares each speaker with the prints of the people who signed for it, in every recording on the server. That is the
exception, and [Shared matching](#shared-matching) describes it. A print only reaches a phone as its own person's print
in either case.

The only thing ScribeWorks works out from a voice is whether it sounds like a person who made a profile (the owner, and
with shared matching on, a colleague who signed). It never works out emotion, age, gender or any other trait. A match never
renames a speaker someone named by hand. A profile never updates itself from later recordings: to change it, the person
makes it again.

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
  setting, and, when stored prints can't be read, a count of them. The admin page never says who has a profile. With
  shared matching on, an admin who can open a recording sees the names and Matched marks anyone else who can open it
  sees, and so can tell that those people signed (see [who sees a name](#who-sees-a-name-and-the-mark)).
- **Turning voice profiles off while shared matching is on** turns shared matching off too, and logs both.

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

### If the voice-print folder was the sign-in keys folder

On SQLite, `SCRIBEWORKS_VOICE_KEYS_DIR` must be a folder of its own. If it is the sign-in keys folder (`<db-path>-keys`), or holds a
copy of a sign-in key, a [built-in backup](backups.md) fails and says so, because it would hold a voice-print key.

If the message names a copy in the `voice-prints` folder of the sign-in keys folder (`<db-path>-keys/voice-prints`), stop
the server, delete that copy and start the server again. Stop it first: a running server keeps a deleted key in memory and goes on using it. Then people whose
voice profile no longer works make it again.

Otherwise the setting's folder is the problem. To fix it:

1. Turn voice profiles off under Settings › Voice profiles. This deletes every print.
2. Set `SCRIBEWORKS_VOICE_KEYS_DIR` to a new, empty folder and restart the server.
3. Turn voice profiles on again. People make their profile again.

The order matters. The old voice key stays among the sign-in keys, and so goes into backups. While old prints are still in
the database, that key opens them. If the setting pointed at the sign-in keys folder in the past and you have changed it
since, the backup succeeds and still holds that old key. The prints themselves are never in a built-in backup.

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
  deactivates the account. Going back to My recordings only does not delete the print. It stops shared matching and
  leaves the print for the person's own recordings. Retention is the same for people who signed for shared matching.
- **Names already given are text, not the print,** and stay after a print is deleted unless the person asked for them to
  be taken off (see [Stopping and going back](#stopping-and-going-back)).
- **Unfinished enrolment.** Parts of a passage that were uploaded but never turned into a profile are deleted after 30
  minutes.
- **Phones.** A phone drops its copy on sign-out, when the device is removed, and after 30 days without a sync. The
  print sits in the phone's secure storage and is excluded from cloud backup. An iPhone keeps secure-storage items when
  an app is removed, so the app deletes a leftover print the first time it opens after a reinstall. In short: sign-out,
  device removal, a 30-day gap or reopening a reinstalled app removes the print from the phone. Removing the app alone
  does not do it.
- **No warning** is sent before the 12-month deletion in this version.
- **Backups.** The [built-in backups](backups.md) leave out voice prints and their keys, so people make their profile
  again after a restore. For backups made any other way, such as a copy of the volume or a database dump: deleting a print
  does not reach into them, so purge any backup that holds prints within 35 days.

## What is stored, and where

| What | Where | How long |
| --- | --- | --- |
| The voice print | The server, encrypted with the voice-print key ring; and the owner's own phones, in secure storage | Under [Retention](#retention) |
| The consent record: who, when, the consent text's version and hash, the language, the policy address and the device | The server's database | Kept after the print is gone. The person can download it |
| Audit events: consent given, profile made, deleted, switch changed | The server's database | Kept. An event never holds a print |
| Per speaker on a recording: match state (Matched or "Is this you?"), the score and the model id | The server's database, on the speaker | With the recording |
| With shared matching: which profile signed for it, and per signature the shared version and hash, the places the person confirmed and the typed name | The server's database | Kept after the print is gone, with the consent record |
| With shared matching: on a speaker matched to a colleague, that colleague's account | The server's database, on the speaker | With the recording |
| With shared matching: that a person pressed Not me on a recording | The server's database | With the recording |
| Audit events: shared matching turned on or off, the list of places changed, signed for shared matching, stopped | The server's database | Kept. An event never holds a print |

Enrolment audio is never kept. Each passage part is decoded, checked, turned into numbers and deleted at once. The
per-speaker voices the server compares during matching live in memory for one run and are not written to disk, logs or
the database. Scores for speakers that did not match are dropped. That includes the scores against every colleague's
print when shared matching is on: only a colleague's winning match is stored, and no near miss is.

A print never appears in an API response other than the owner's own phone download, and never in an export, the admin
page, a log, a webhook, an MCP tool or an AI prompt. A name given by a match, the owner's or a colleague's, does not raise a `speakers.named` webhook,
because that would show who has a profile. Only a hand rename does. The name is still a name: with shared matching
on, it flows into summaries, exports, MCP and AI prompts like any other.

## What leaves the phone

Only the phone's pick of its owner: `{ number, score, modelSha }`, the speaker number the phone chose, its score and the
model's sha256. Never a vector, never a per-line label. The server checks that speaker again when it has the audio.
Without the audio, the hint shows as "Is this you?" and never as Matched. See [speakers-on-phone.md](speakers-on-phone.md).

## Shared matching

Shared matching lets a person who signed for it be named in recordings made by anyone on the same server. It is a second
switch under voice profiles, off on a new server and off after an upgrade. It covers the whole server or nothing: there
are no teams or groups. Each person also chooses for themselves, so a server where the admin turned it on can still have
people who only want their own recordings.

### What it does

With both switches on, the server compares each speaker in a recording with the owner's print, as before, and with the
print of every person who signed. It does this on the server only. A print never goes to a colleague's phone, and a
phone's dashed You mark still uses only its own person's print.

A print is compared only when the person's choice is Everyone's recordings, their profile is ready and its print can be read, their
account is approved, they are not the recording's owner, and they have not pressed Not me on that recording. A speaker
with less than 4 seconds of speech can't be named after a colleague.

A colleague gets a speaker's name only when the match is clear:

- the score is at least 0.65, and
- it is at least 0.15 ahead of every other person's score on that speaker, the owner's included, and
- it is at least 0.10 ahead of the same colleague's score on their next-best speaker in that recording.

A weaker match shows nothing at all. The owner is never asked "Is this Lena?", so a close guess never tells anyone who
has a profile. The speaker stays Speaker 2 and the owner can type a name as usual. The numbers come from the measurement
below.

What a match never changes: a name someone typed, a speaker the owner confirmed or answered Not me for, and a match
kept after its person stopped (see [stopping](#stopping-and-going-back)). A recording made before a person signed isn't
looked at again on its own. That person can be named in it only when its owner presses Identify again. A match
sends no `speakers.named` webhook. It is still a name, so it appears in summaries, exports, MCP and anything else made from
the transcript.

If a colleague's voice fits a speaker clearly better than the owner's does, the colleague gets the name. If the two are
too close to call, a colleague who scores at least 0.65 turns the owner's Matched into "Is this you?" and nothing is said
about the colleague. A colleague who scores under 0.65 never affects the owner.

A recording with no audio on the server isn't matched. A phone that keeps Upload audio off never gives the server the
audio, so colleagues stay Speaker N in that recording.

### The switch and its checklist

An admin turns shared matching on under Settings › Voice profiles. It needs voice profiles to be on, the list of places
(below) and all four boxes of its checklist ticked:

- Our retention policy says profiles can also name people in colleagues' recordings.
- We tell people in meetings that voices may be compared with colleagues' voice profiles.
- We've done an impact assessment for this, or checked that we don't need one.
- We've read the shared matching part of Voice profiles and the law.

Turning it on, turning it off and changing the places are each logged with the admin's name. The log for turning it on
and changing the places keeps the list of places. The admin page shows how many of the people with a profile signed. It
never says who.

The first template below is the policy your first tick refers to, the second is the notice your second refers to, and
the third is the impact assessment.

### The places and nobody checks them

The consent asks each person to confirm that they live and work outside a list of places. The default list is the EU and
EEA, the United Kingdom, Switzerland, Illinois, Texas, Washington and Colorado. An admin edits the list when turning the
switch on and at any time while it is on, with at least one place and at most 50, each up to 60 characters.

ScribeWorks doesn't check where anyone lives. It asks, and it keeps the list the person confirmed in their consent
record. The declaration keeps people in the strictest places out of the group of people who are matched. It is not the legal
basis: the legal basis is the explicit consent to the wider purpose (see [the law page](https://docs.scribeworks.app/admin/voice-profiles-law/#shared-matching)).

- **A place you add applies only to people who sign from then on.** People who already signed are still named, even if
  they live in the new place. Taking a place off changes nothing for anyone who signed.
- **A person who moves into a listed place** has to go back to My recordings only. ScribeWorks can't detect the move.

### What each person signs

Each person picks one of two choices on their Voice profile page, on the web or the phone:

- **My recordings only.** What a profile has always done. Nobody else's recordings are compared with the person's voice.
- **Everyone's recordings on this server.** The person is named when they speak in a colleague's recording. They sign
  for this first.

A profile made before shared matching existed stays My recordings only until its person signs. ScribeWorks doesn't ask
for a new policy address when the switch comes on, so nobody who keeps My recordings only signs again. Your policy page
does need to say that profiles can also name people in colleagues' recordings (the first tick), so update it at the same
address before you turn the switch on. Changing the address would make everyone sign again.

The shared consent is version `shared-1`, in [template 5](#template-5-shared-consent-text-version-shared-1). It has two
ticks: one to be named, and one for where the person lives and works. Someone who already has a profile signs only for
this and uses the same print. They don't read the passages again. Someone with no profile picks Everyone's recordings
first and signs both consents in one go.

- **While the switch is off,** only a person who signed before may sign again, so that they can change their choice. Anyone
  else sees nothing about shared matching.
- **The consent record** (`consent-record.txt`, which the person downloads) has one line per signature and gains an
  eighth field, `livesOutside`, with the list of places the person confirmed. A signature for both purposes at once
  gives two lines. A signature for the shared purpose alone gives one.
- **A change to a word of `shared-1`,** or to the retention policy's address, makes everyone who signed it sign again.
  Until they do they are named in their own recordings only, and their page says so.
- **The hash a signature records** is of the text for this server with the number of people left out, because that
  number changes daily and isn't recorded.

### Who sees a name and the mark

- **Everyone who can open the recording sees a colleague's name and its Matched mark,** because the person agreed to be
  named in it. Its tooltip says whose profile it came from, for example "Recognised from Lena's voice profile".
- **They don't see the mark on a person who has not signed.** That includes a recording's owner who picked My
  recordings only, and a person who went back to My recordings only after being named. That person still sees their own
  mark. The consent for My recordings only doesn't say others will know a profile exists.
- **Turning the switch off doesn't hide marks already given.** A signature still stands while shared matching is off, so
  others keep seeing the mark on people who signed, until those people go back or delete their profile.
- **"Is this you?" is shown only to the recording's owner.**
- **A person sees a count of the recordings they are named in, and the ones they can open** (the latest ten). Recordings
  they can't open are only counted.
- **An admin sees counts, never a list of who signed,** and can recognise a name in a recording they can open, as anyone
  can. The older promise that admins can't tell who has a profile no longer holds in full, and the consent says so.
- **The person recording can't keep colleagues' names out of their recordings.** The admin decides for the server by
  turning the switch off. The notice to participants (template 2) is the only protection people in a meeting who never
  signed have, and they are compared too, to find the people who did.

### Not me

A named person can press Not me on a recording they can open. The recording's owner has Not <name> on the same row. Either
one takes the name off, clears the match and records that this person is not matched in this recording again, even
when the owner presses Identify again. The owner's screen refreshes when the person takes their name off.

### Stopping and going back

- **Back to My recordings only** stops shared matching at once. The print stays and still names the person in their own
  recordings.
- **Names already given stay,** unless the person ticks the box that takes their name off the recordings where their
  voice was matched. They become Speaker N again. Names typed by hand and summaries already written stay. Deleting the
  whole profile offers the same box.
- **A name that stays is kept.** If the owner presses Identify again, the name and its mark stay, and nobody else's match
  replaces it.
- **Deleting the profile, or an admin turning voice profiles off,** deletes the print, so nothing can be matched any more.
  Names given before stay, unless the person ticked the box. After a turn-off by the admin a person has to make a new
  profile and sign again.
- **A person who makes their profile again in an older phone app** stops shared matching. That app only shows the first
  consent text, which says the voice is never used in other people's recordings, so what they last signed says that.
  Current web and phone apps carry the choice over and ask them to sign for both again.
- **Turning the switch off,** and on again later, keeps every signature and every name. Nothing is deleted and nobody
  signs again. While it is off, a person who signed sees their choice as Paused and can still go back, so they can
  withdraw before it comes on again.
- **Someone's account turned off or removed** deletes their print at once. Names stay.

### What is stored and logged

- **On the profile:** which signature, if any, is its shared consent.
- **On a signature:** the shared version and hash, the places the person confirmed, the typed name, the device, the
  language and the policy address. Switching shared matching on or off and changing the places are logged as events
  with the admin's name and the places, never a print.
- **On a speaker matched to a colleague:** the colleague's account, the score and the model id, with the match. A match
  with the owner is stored as before.
- **For Not me:** the recording, the person and the time.
- **Never stored or logged:** other people's scores, a near miss, a "Suggested" state for a colleague, or a print. A
  speaker's voice during a run stays in memory.
- **Stays on the server:** matching, and every print other than the person's own copy for their own phones.

### How often a wrong name happens

The two numbers were chosen by measuring wrong names on public meeting recordings, so read the measurement with its limits.

- **Data:** public recordings, English only. The voices tested are 28 people in 7 series of meetings from the AMI corpus.
  The crowd of other signed people was drawn from 454 people (129 from AMI, 325 LibriSpeech readers). Every print was made
  from a headset recording. The measurement used the server's own speaker model. The rest of the rule was re-written in a
  script and not run in the server.
- **At 0.65 and 0.15,** with 100 or 300 people signed, a colleague's name landed on someone who never signed (or on the
  owner) in 0 of about 47,500 cases on a microphone far away on a table, and 0.13 to 0.16 in 100 on headset audio,
  with the upper bound of the 95% interval at 0.45 in 100.
- **The cost:** about 14 in 100 of the people who signed (an interval of 7 to 21 in 100) stayed Speaker N in a table microphone
  recording, and under 1 in 100 on a headset. At the earlier values, 0.50 and 0.10, wrong names reached about 2 in 100
  speakers on a table microphone and 4 to 5 in 100 on a headset.
- **Not covered:** any language other than English, including Thai and other Asian languages, which is the biggest gap.
  Real crowds with siblings, similar voices, two accounts for one person, and diarizer mistakes (two people joined into
  one speaker). Enrolment on a browser or phone microphone rather than a headset. Only 28 people stand behind every
  figure, so a zero means none was seen.

Before you rely on it, test it with your own consenting people, in the languages and on the microphones your server
sees. A wrong name is taken off with Not me by the named person, or with Not <name> by the recording's owner.

## Operator checklist

The admin page asks you to tick its checklist before the switch turns on, and again when you change the policy
address. The templates below help with it: a published retention policy (the first), a notice for
other people in recordings (the second) and an impact assessment where your law asks for one (the third). The boxes on the
page itself have the exact wording. Shared matching has its own checklist of four boxes, listed in
[its section](#the-switch-and-its-checklist), and each of them is answered by a paragraph or an addendum in those same
templates.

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
> [If you turn on shared matching, replace this paragraph with the shared matching paragraph below.]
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

If you turn on shared matching, publish this paragraph in place of "Why", and add the sentence after it to "Your choices":

> **Why (shared matching on).** To label you in your own recordings. If you also choose "Everyone's recordings on this
> server" and sign for it, to label you when you speak in recordings made by anyone with an account on [server name], so
> that everyone who can open such a recording sees your name in it and can tell that you have a voice profile. We do not use
> it to sign you in or to learn anything else about you, and we do not sell or share it with [recipients, or "anyone"].
> To find the people who chose this, the server compares every voice in a recording with the prints of the people who
> signed. It does not keep the result for a voice that matched nobody, and it does not make a print of anyone who has
> not made a profile. Matching happens on [server location and operator] and never on a colleague's phone.
>
> **Going back (shared matching on).** In Settings › Voice profile you can go back to "My recordings only" at any time,
> which stops the matching at once. Names already given stay, unless you tick the box that takes your name off. We keep
> your choice if we turn shared matching off and on again. A print is deleted [number] months after you last used
> ScribeWorks whichever choice you made.

### Template 2: Notice for other people in recordings

With shared matching off, a voice profile compares a speaker only with the recording owner's own print, and with it on
the server also compares each speaker with the prints of colleagues who signed for it. Either way, other people's voices
are in those recordings and are processed in the comparison. Give this to people you record, or put it where you tell
them a recording is being made. If you turn on shared matching, use the second version.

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

Version for when shared matching is on:

> **About this recording: [organisation name]**
>
> This conversation may be recorded and transcribed using ScribeWorks. ScribeWorks may compare each voice in the
> recording with the voice profiles of colleagues on [server name] who chose to be named in other people's recordings.
> If one of them matches, the transcript shows that colleague's name, and anyone who can open the recording can see it.
>
> It does not make a voice print of you if you have no profile, and does not keep anything about how your voice sounds.
> The result of a comparison for a voice that matched nobody is thrown away. If a voice is wrongly named, the named
> person or the person who made the recording can take the name off. [If true: The recording itself is kept for [period]
> and stored on [location].]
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
> 6. **Measures.** Encryption with keys kept apart from the database; with shared matching off, matching only the owner's
>    own print in their own recordings; no print in exports, logs, webhooks, MCP or prompts; retention of [number] months
>    unused; delete on request; audit log; admins see counts only. With shared matching on, see the addendum.
> 7. **Retention and deletion.** As in the retention policy at [address]. Backups purged within [number] days.
> 8. **Consultation and sign-off.** Consulted: [people]. Reviewed by [name] on [date]. Next review: [date].

Add this addendum when you turn on shared matching:

> **Addendum: shared matching**
>
> A. **Description.** The server compares every speaker in a recording with the print of each person who signed for
>    shared matching, among [number] people with a profile today, to name them in recordings made by anyone on
>    [server name]. Everyone who can open the recording sees the name and can tell the person has a profile. Matching
>    runs on [server location] and never on a phone other than the person's own.
> B. **People who never signed.** Their voices in a recording are compared with every signed print and the result is
>    discarded unless it names a colleague. The person recording cannot switch this off. Lawful basis for it: [basis].
>    Notice given at: [where]. Reviewed by a lawyer on [date].
> C. **Lawful basis and consent for signed people.** Explicit consent `shared-1`, separate from the consent for the
>    profile, with a declaration that the person live and work outside [places]. The declaration is a gate, not the basis.
>    Places this server uses: [places]. Last changed: [date].
> D. **Wrong names.** The thresholds are 0.65 and 0.15. Measured on public recordings in English, 28 test people: 0.13 to
>    0.16 wrong names in 100 speakers on headset audio and none seen on a table microphone, with about 14 in 100 signed
>    people not named on a table microphone. Our own test with [number] consenting people on [date]: [result]. Languages
>    and microphones we use that the measurement did not cover: [list].
> E. **Transfers.** The server is in [country]. People are in [countries]. Rules on sending prints abroad that apply:
>    [rules and the basis you use].
> F. **Identification only.** The server names people who signed. It does not infer emotion, age, gender or any other trait.
> G. **Risks and measures.** [A wrong colleague's name; people learning that a colleague has a profile; a person moving
>    to a listed place; prints compared against people who never signed.] Measures: Not me for the named person and the
>    owner; going back at once; names removed on request; admins see counts only; the print never leaves the server for
>    anyone else's phone; [your own measures].

### Template 4: Consent text, version 1

This is what ScribeWorks shows for the profile itself, word for word, so your own paperwork can refer to it. It is the
only consent a person signs for My recordings only. The text lives in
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

### Template 5: Shared consent text, version shared-1

This is the second consent, for being named in colleagues' recordings, word for word. The text lives in
`SharedConsentText` in the source and is not editable on the admin page. Any change to a word is a new version, and
everyone who signed it signs again. It is the same text on the web and the phone: the phone gets it from the server.

`[server name]` is the name of your server. `[number] people today` is how many people have an account on it ("1 person
today" when there is one). `[number of months]` is your unused-months setting ("1 month" or "[n] months"). `[places]` is
your list of places as one phrase, for example "the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or
Colorado". The page also shows your policy address and a link to the law page. A person who already has a profile sees
the first opening paragraph below. A person with no profile who picks Everyone's recordings sees the second opening
paragraph instead, under the heading of template 4, and signs once for both. Everything after the opening paragraphs is
the same for both.

> **Be named in your colleagues' recordings**
>
> [Opening for someone who already has a profile:]
>
> Your voice profile names you in your own recordings. Sign here to let ScribeWorks use the same voice print, a biometric identifier, in your colleagues' recordings too. You don't need to read the passages again.
>
> [Opening for someone with no profile yet:]
>
> ScribeWorks will make a voice print from a short sample of your voice. A voice print is a biometric identifier: a set of numbers that describes how you sound, not a recording.
>
> What it's for: to label you in your own transcripts, and to put your name on your voice in recordings made by anyone on this server. It's never used to sign you in, and it's never sold or given to anyone.
>
> Who will know: everyone who can open one of those recordings sees your name in it, and can tell that you have a voice profile. Your name also appears in its summaries, exports and anything else made from the transcript.
>
> Whose recordings: everyone with an account on [server name], [number] people today. People who join later are included. If your admin turns this off and on again, your choice still counts.
>
> Where it's kept: on [server name] and on your own phones signed in to it, never on a colleague's phone. The sample audio is deleted as soon as the print is made.
>
> Changing your mind: in Settings › Voice profile you can go back to your own recordings only, or delete the profile. Either one stops the matching at once. If you do neither, the print is deleted [number of months] after you last sign in.
>
> [ ] I agree to being named in recordings made by anyone on this server
>
> [ ] I live and work outside [places], and I'll go back to My recordings only if that changes
>
> If you can't tick this one, choose My recordings only.
>
> Type your full name to sign
>
> [Sign]

## Related pages

- [Voice profiles and the law](https://docs.scribeworks.app/admin/voice-profiles-law/)
- [database.md](database.md): the database, migrations and the sign-in keys
- [storage.md](storage.md): where audio is kept
- [speakers-on-phone.md](speakers-on-phone.md): what the phone finds and sends
