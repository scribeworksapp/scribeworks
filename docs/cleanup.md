# Clean-up and vocabulary

Clean-up turns the raw transcript into text you can read: punctuation, casing, paragraphs and, depending on the mode, fewer
fillers. It also writes your own words the way you want them, so "cube control" comes out as "kubectl". The raw transcript
is never changed. Every recording keeps both, and a switch on the recording moves between Clean, Changes and Raw.

## What it needs

Clean-up runs on the model an admin picks for the Clean-up task under Settings › AI, or on the Default model when none is
picked. It can have a fallback of its own ([docs/ai-models.md](ai-models.md)). With no model set up, nothing is cleaned up,
and Settings › Clean-up says so. Settings › Clean-up shows which model the task uses.

## What leaves the server

For each recording, clean-up sends the AI model:

- the transcript's text, in numbered lines;
- your vocabulary: your words and the server's, as write-as and heard-as pairs;
- the mode you chose (Verbatim, Light or Polished).

Audio is never sent. If the model is a Cloud one, the
transcript text goes to that provider, so pick a model you trust with that text. Settings › AI marks each model Local or
Cloud, and a Local model never falls back to a Cloud one. The server's logs name ids, counts and failure kinds, never transcript or vocabulary words.

## Modes

| Mode | What it does |
|---|---|
| Verbatim | Keeps every word. Fixes punctuation, casing and vocabulary words. |
| Light | Also removes fillers, repeats and false starts, and adds paragraphs. This is the default. |
| Polished | Also smooths broken sentences and grammar. It never adds facts. |

After the model answers, the server checks each line against its raw text. A line that lost too much of what was said stays
raw. Each person sets, under Settings › Clean-up, whether new recordings are cleaned up on their own, whether a recording
opens in Clean or Raw, and their default mode. A recording's mode menu runs it again in another mode.

## Vocabulary

Your vocabulary is a list of words with what to write and, optionally, what clean-up often hears instead. Add one from a
transcript line, or on the Vocabulary page. The server has its own list too, which only admins edit. Both apply. When both
list the same word, yours wins.

After you add a word, ScribeWorks offers to clean up again the recordings whose raw text has the heard-as form. It never
does so for recordings that don't.

### CSV import and export

The Vocabulary page imports and exports a list as CSV. The columns are `write_as,heard_as,note`, with several heard-as
forms in one cell separated by `|`. Fields with commas, quotes or line breaks go in double quotes (RFC 4180), and a leading
byte order mark is fine.

```csv
write_as,heard_as,note
kubectl,cube control,
MinIO,min io|mini o,Our object store
```

An import shows what each row would do before it changes anything: new, adds heard-as forms to a word you already have,
skipped because nothing is new, or a problem with the row's line number and a reason. A file may be up to 1 MB and 5,000
rows. Words you import are never cleaned up again on their own; a banner afterwards offers it. Only admins import into the
server's list. Export writes the list in write-as order.

## On the phone

The phone downloads your merged list, yours and the server's, so it can show it and keep it up to date. Whether it also
helps the phone's own transcription depends on the speech model. GigaSpeech 2 Thai takes your words as hints while it
transcribes, because the app downloads the extra vocabulary file it needs. Whisper small and SenseVoice take no hints, and
Parakeet would need that file beside it, which the app doesn't download. Whether the hints help on real Thai recordings
isn't measured yet. The server's clean-up applies your words either way. Recordings transcribed earlier are not transcribed
again, unless you use Transcribe again on the phone.

## Old recordings

Recordings uploaded before clean-up existed are not cleaned up in bulk. Each shows "Not cleaned up" with a Clean up button.
Summaries keep reading the raw transcript.
