# Correcting transcripts

People who join "Help improve transcription" can fix wrong words in their own transcripts on the web. This page is for
whoever runs the server. It covers who can correct, what is stored, what the server does when text is made again, what
admins see and can export, and what to tell the people on your server.

## Who can correct

Joining is one switch per account, off by default, and the server stores it, so the web and every phone agree. It is in
these places:

- On the web, in Settings › Improve transcription.
- On the phone, in the Upload and privacy step of the setup wizard, and in Settings › Processing & upload › Upload &
  storage. The row is called "Help improve transcription".

Turning it on opens a sheet with the five points and Turn on and Not now buttons, on the web and on the phone. Turning it
off asks first, on the web and on the phone: "Stop helping improve transcription?", with Keep it on and Turn off.

A person can correct a line when all of these are true:

- They joined.
- The recording is their own. People a recording is shared with read the corrected text and can't edit it.
- The recording has its audio on the server.
- The admin switch (below) is on.

To join, a person needs at least one recording of their own with audio on the server. Without one the switch is off and
the page says so. There is no Correct on any other recording and none in the phone app. The phone only holds the switch.

If the person turns the switch off, the words they corrected stay corrected. Correct disappears. Their recordings and
changes drop out of the admin figures. If they join again, they count again.

### Upload audio on the phone

Joining needs audio on the server, and the phone's Upload audio setting decides whether that phone sends it.

- The row says "Needs Upload audio" while Upload audio is off and the account hasn't joined. If Upload audio is on but none
  of the person's recordings has audio on the server yet, the row says so.
- Turning Upload audio off on a phone of a joined account asks "Turn off Upload audio?". It says this also turns off Help
  improve transcription for the whole account, because it needs the audio. Turn both off does both. Keep both on does
  neither.
- If the account joined somewhere else, such as on the web or on another phone, and this phone has Upload audio off, the
  account stays joined. This phone's row says "On for your account. This phone sends no audio". Only turning Upload audio
  off, as above, ends it.

## How a correction works

On a recording they own, a joined person can select a word and choose Correct, or hover a line and choose the Correct button under it. This works in the Clean and Raw views. The line becomes a text box. Enter saves and Escape cancels.

After a save a message says "Corrected." with Undo, which stays for ten seconds. For a word change it also offers
"Always write it this way?", which opens the Write as dialog already filled in. A box left empty, or with no letters or digits, removes the line (the button says Remove line). The message says "Line removed." and Undo puts the line back. Undo says the line changed if a later edit, such as a split, took its
place.

Two cases stop a save:

- Clean-up is queued or running on the recording. The page says "Cleaning up… You can correct lines when it's done."
- The line changed while the box was open, for example in another tab. The box shows what the line says now and offers
  Save mine. If the line was removed, it says so and can only be cancelled.

## What changes in the stored text

A correction changes the stored text. The transcript at rest is always the current one. Summaries, search, downloads, MCP
and webhooks read it, so they all get the correction. The Raw view on the web shows it too.

Each line has a transcript text and, after clean-up, a cleaned text. A correction changes both in one save. The person
edits the line they see. The server finds the same words in the other text and changes them there. It widens to the
nearest words the two texts share, so a fixed number or a removed filler leaves the rest of the other text alone. A change to punctuation alone touches only the line that was edited. A change of capitals goes across to the other text
too. When no words can be lined up, the whole transcript line
becomes the new text.

The summary is not made again by itself. When a correction was saved after the summary was made, its card says "You
corrected the transcript after this summary was made." and offers Regenerate. People a recording is shared with don't see
that notice.

## What the history keeps

Every change is added to a separate history table. The transcript is never read from it. Undo, the summary notice, re-runs and the admin page read it. A row holds:

- the line and its time in the audio, and where in the line the change starts;
- the words before and after, in the transcript and in the cleaned text when there is one;
- the kind of change, below;
- the speech model of that transcription, the language and the clean-up mode and model;
- who made it and when.

It never holds a copy of the transcript. Rows are never deleted. An Undo is another row. An earlier version of a line is
rebuilt by undoing the changes backwards from the current text.

Each kind is worked out when the change is saved:

| Kind | Meaning |
|---|---|
| Misheard | The speech model got the word wrong. |
| Cleanup | The transcript was right and clean-up broke it. Only a correction made in the Clean view can be this. |
| Formatting | Only punctuation or capitals differ. Not a transcription error. |
| Rewrite | Most of the line changed: at least three words, and more than half of the words of the longer version, differ. Probably not what was said. |
| Removed | The person cleared the line. |

Undo, and a correction put back after a re-run, are recorded too. Neither counts as the person's own correction on the
admin page.

### What each phone sends about a transcript

With the first upload of a recording and with every Transcribe again, the phone sends how the transcript was made, to
anyone's server whether or not they joined: the speech model, the model file version, the phone model, the system and app
version, when it finished, how long transcribing took, how often it paused for heat or low battery, and whether vocabulary
hints were used. The phone's What leaves this phone sheet lists most of these. A recording that was transcribed before the
phone sent these has none of them. The server keeps them as one row per transcription with the speech model. Transcribe again adds a row and never
overwrites an old one. These rows hold no transcript text, and a correction points at the transcription it was made on.

## When the text is made again

| What runs | What happens to corrections |
|---|---|
| Clean up again | Clean-up reads the corrected transcript line, so most corrections carry through. If a corrected word comes back wrong, the server puts it back from the history. |
| Transcribe again, on the phone or on the server | The new lines replace the old. Before that, the server saves the old text of the lines that were corrected, and only those, with their changes. A correction is put back when the same wrong words turn up at the same time in the new transcript. The rest leave the transcript and stay in the history. |
| Split a line | Corrections wholly after the cut move to the new second line. One that the cut runs through stays with the first part and still counts in the figures. An earlier version of either half can't give back the whole original line. |

## The admin page

Admins see Settings › Corrections, under This server. It shows words changed by the people who joined, over the last 30
days, 90 days or 12 months:

- Four counts: speech model misheard, clean-up broke a good word, formatting, and rewrites.
- Words most often corrected (misheard words only): the corrected word, what it was written as, how many times, in how many recordings, and
  whether it is already in the server vocabulary. Add to server vocabulary opens the vocabulary dialog filled in.
- Misheard words per speech model and per language, with a rate per 1,000 words.
- Recordings with the most corrections: owner, date, length and speech model. There is no title and no link.

Only people who joined now are counted. An undone correction is not counted.

### The server switch

The switch "People on this server can join" is at the top of the page and is on by default. Turning it off asks first.
While it is off:

- Nobody can correct words, and Improve transcription disappears from everyone's Settings.
- People who joined stay joined. They count again when the switch is turned back on.
- The page shows the switch and the number who joined, and no figures.
- Corrections stays in the admins' Settings so they can turn it back on.

## The export

Admins can download the corrected lines as one zip, for testing or training speech models. When there is something to
export, a panel at the bottom of Settings › Corrections says what it holds, for example "187 corrected lines · 19 min of
audio · 4 people", and has an Export .zip button. The zip covers the period the page shows. Only admins can download it.
While the server switch is off there is no panel and the download answers 409.

### What goes in

A line goes in when someone who has joined now corrected it in the period, and the recording has its audio on the server.
That covers a misheard word, a clean-up that broke a word, and a line that was removed. The period counts from when the
correction was saved. A correction that Clean up again or Transcribe again put back counts from when it was put back.

These stay out:

- Lines that were rewritten. They are probably not what was said.
- Lines where only punctuation or capitals changed.
- Corrections that were undone.
- Corrections made on an older transcription. After Transcribe again, only the current one counts.
- Lines a split cut through, because the audio and the words no longer match.

Lines left out for a fault are counted in `export.json` under one of five reasons: `split_cut`, `history_inconsistent`
(the history does not add up), `no_time_span` (the line has no length), `audio_missing` (the recording's audio file is gone
from storage) and `audio_unreadable` (ffmpeg could not cut a clip). Lines left out on purpose are not counted.

### The files

| File | What it holds |
|---|---|
| `audio/<id>.wav` | One clip per line, from its start to its end: 16 kHz, mono, 16-bit. No padding. The id is the recording and the line number, for example `r0001-l0012`. |
| `manifest.jsonl` | One JSON object per line. `audio_filepath`, `duration` (the clip's length in seconds) and `text` are the NeMo manifest keys, so the file trains as it is. `text` is the line as it reads now, and empty for a removed line. Then `id` (as above), `recording` and `person` (numbers for this export only), `line` (the line's number) and `offset` (where the clip starts in the recording, in seconds). Then `heard_text` (the line as the speech model wrote it), `clean_text`, `language` and `changes` (what was corrected, oldest first). Then the speech model (`speech_model`) and its file version, how it was transcribed (`transcribed`: `upload`, `again`, `server` or `backfill`), the phone, app and system, whether vocabulary hints were used, and the clean-up mode and model. A value that isn't known is `null`. |
| `export.json` | The format and version, the period, and the totals for lines, audio seconds, recordings and people. `left_out` lists the faults above with a count each. |

Nobody is named. Recordings and people are numbered (`r0001`, `p01`), and the file has no emails, titles or recording ids.
Nothing inside the zip has a date. The download's name has the day it was made, for example
`scribeworks-corrections-2026-12-15.zip`.

### Reading the zip

The zip is streamed as it is made, and nothing is kept on the server. Its entries are stored without compression, with
data descriptors. Python's `zipfile`, `unzip` and .NET read it. Java's `ZipInputStream` doesn't.

Cutting the clips needs ffmpeg, which the image has. Without it every line is left out as `audio_unreadable`.

### What the page doesn't show

The figures at the top don't count removed lines or corrections that were put back, and the export does. So a period with
only removed lines shows "No corrections yet" above a panel that has lines in it.

### Take care

The clips hold people's voices, and so can the words. Treat the file like the recordings it came from. Keep it where you
keep them, and say in your privacy notice that admins can export it.

## What is stored and where it goes

- Corrections and history stay in the server's database. Nothing is sent to ScribeWorks.
- Admins can see the words before and after, the owner's name, the date, the length and the speech model. They can't open
  the recording from this page.
- Admins can export corrected lines with their audio (see [The export](#the-export)). The file names nobody, and the server keeps no copy
  of it.

## What to tell your people

The sheet people see says that corrections and recordings train the speech models on this server, that admins see what
they change, and that other people's voices are in their recordings too. It also says the data stays on this server unless
an admin exports it. Admins can: see [The export](#the-export). If your policy needs more, such as a notice for people who
are recorded, add it where you keep your other notices. [Voice profiles](voice-profiles.md) has a template.

See also: [Clean-up](cleanup.md) for the cleaned text and vocabulary, [Summaries](summaries.md) for
Regenerate, and [Speech models](speech-models.md) for Transcribe again.
