# Transcribing on the server

By default the phone transcribes a recording itself and sends the finished transcript to your server, with the audio for playback while Upload audio is on. Server transcription is the other choice: the phone sends the audio without a transcript, and the server transcribes it with a bigger model than a phone can run. The models can run on your server, or an admin can let people use a cloud speech model through a provider.

This page is for whoever runs the server. It covers turning the feature on, the models and the memory each one needs, where the model files live, cloud models and consent, and the settings the server reads.

## What stays the same

- Server transcription is off by default. Until an admin turns it on and offers at least one model, phones show no server option and everything works as before. A person who never turns it on never sends audio for transcribing.
- Each person chooses for themselves. They turn on Transcribe on your server in the phone's Settings and pick one of the models the admin offers. A person who does so sends every recording's audio to the server to be transcribed, even with Upload audio off.
- Meeting audio goes to a cloud provider only when the admin has allowed cloud speech models, the admin has offered a cloud model, and the person has agreed to send audio to that provider. See [Cloud models and consent](#cloud-models-and-consent).
- A local model never falls back to a cloud one, also when the local model is withdrawn and the default is a cloud model. A recording that was queued for a model that runs on your server is never sent to a provider, whatever goes wrong. Each time a cloud model is opened the server checks again that cloud models are allowed, that the provider still exists and that the model is still offered. If not, the recording fails. It is never switched to another model.

## Turn it on

Admins find the page under Settings › Transcription, in the group for this server. Phones read what it offers.

1. Switch on Server transcription.
2. Under the local models, choose Download on each model you want. The server fetches the files from Hugging Face from a fixed revision, checks every file against its published checksum, and only then uses it. A download runs in the background; the page shows its progress.
3. Switch Offer on for a downloaded model. A model can't be offered until it is downloaded on this server, and a model that needs more memory than the server has is greyed out and can't be offered (see [Memory](#memory)).
4. Pick a Default. It is the model people get when they have not picked one, or when the one they picked is no longer offered. Someone who picked a local model only ever gets another local one: if none is offered, the phone transcribes.

Taking a model off the offer, or removing it, doesn't touch recordings that already have a transcript. Remove deletes the model's files, and the server refuses while a recording is being transcribed with that model.

If you offer no model, the phone says so.

## Models

| Model | Languages | Download | Memory it needs | Agreement |
|---|---|---|---|---|
| Whisper large-v3-turbo (int8) | 99 | 1.0 GB | 3.5 GB | 89.19% |
| Cohere Transcribe (int8) | 14 | 2.9 GB | 5.0 GB | 90.43% |
| Parakeet TDT 0.6B v3 (int8) | 25 European languages | 0.7 GB | 2.5 GB | 88.09% |
| Whisper large-v3 (int8) | 99 | 1.8 GB | 7.0 GB | 89.54% |

For comparison, Whisper small, the model the phone downloads by default, scored 87.45%. Makers, licences and sources are on [speech-models.md](speech-models.md).

Agreement is how closely a model's text matched reference transcripts of three test meetings, pooled over all three. The meetings are private recordings, so they are not published, and three meetings are a small sample. Treat the gaps of a point or two as small, and try a model on your own recordings before you rely on the numbers. No other quality claim is made here.

Every model is listed with its languages in Settings › Transcription. Cohere Transcribe knows 14 languages: English, French, German, Italian, Spanish, Portuguese, Greek, Dutch, Polish, Chinese (Mandarin), Japanese, Korean, Vietnamese and Arabic. The two Whisper models cover 99.

## Memory

None of these models fits in a 1.5 GB container. Even Parakeet, the smallest, needs 2.5 GB by the same measurement, and so does the phone's Whisper small.

The numbers above were measured in a test harness, not in a running server: the same sherpa-onnx library version as the server, four CPU cores, and each model run over the three test meetings. Each figure is the harness's highest memory use, plus about a quarter for headroom, rounded up to half a gigabyte. The harness also held the decoded audio and the scoring code, so a running server may use less or more. Take the figure as a safe minimum for the model on its own, and leave room for the rest of the server on top. The server runs one transcription or speaker-finding job at a time, so two models never load together.

The server reads its own limit from the container (cgroup v2, then v1) or, with no container limit, from the machine's total memory. Settings › Transcription shows it, for example "6 GB on this server". A model that needs more than that is greyed out with the reason, such as "Needs 5 GB of memory; this server has 3 GB". When the server can't read a limit it says "Memory limit unknown" and greys nothing, so check it yourself.

### Giving a container more memory

Set the memory limit when you start the container, then reload Settings › Transcription.

With Docker:

```bash
docker run --memory 8g ...
```

With Docker Compose:

```yaml
services:
  scribe-works:
    deploy:
      resources:
        limits:
          memory: 8g
```

On Kubernetes, raise `resources.limits.memory` on the container. On a virtual machine or a hosting plan, choose a size with more memory than the model needs. Pick a limit above the table's figure for the model you want, since speaker finding and the rest of the server also need room. Speaker finding has its own figures in [configuration.md](configuration.md).

## Where the model files live

Each model is a folder under `SCRIBEWORKS_SPEECH_MODELS_PATH` (default `/data/speech-models`). Keep it on a mounted volume, so a restart doesn't download the files again, and with room for the download sizes above. Nothing else is stored there.

If your audio is in an S3-compatible bucket (`SCRIBEWORKS_BLOB_S3_CONNECTION`, see [storage.md](storage.md)), the server also keeps the model files in the same bucket under `models/` (after your connection's own `prefix`). An instance that needs a model looks on its own disk first, then in the bucket, and only then goes to Hugging Face. What it fetches from Hugging Face goes up to the bucket, so several instances download a model once between them. If the upload to the bucket fails, the instance keeps its own copy and logs a warning. With the folder store there is no bucket, and each instance keeps its own files.

The files in the bucket are a cache. Removing a model in Settings › Transcription deletes them there too.

## Cloud models and consent

Cloud speech models are separate from the chat models used for summaries and clean-up. An admin sets them up in Settings › Transcription:

1. Switch on Allow cloud speech models. It is off by default, and the dialog says that people who pick a cloud model send their meeting audio to that provider, which may keep it.
2. Choose Add a cloud speech model and pick one from a provider's list. Providers are the ones in Settings › AI; a Local server provider has no speech models to add, so it isn't listed.
3. Offer it and, if you want, make it the default.

What happens to the audio:

- The server cuts the recording into short phrases and sends each phrase as its own request. It doesn't send the whole recording, and it takes the line times from its own cuts, not from the provider.
- Each person agrees once per provider, and agreeing to one provider doesn't cover another. The phone asks before the first recording that uses a cloud model. A recording is queued for a cloud model only when that person has agreed to that provider. If they haven't, the server uses its default model instead and says so.
- With Allow cloud speech models off, the server refuses cloud models even if an old phone asks for one.
- OpenRouter passes the audio on to the company that runs the model. That company's own data policy applies, and OpenRouter's is linked next to the model. With the OpenRouter privacy switch in Settings › AI on (it is on by default), each request asks OpenRouter to use only hosts that don't keep or collect data. The server can't check that the hosts comply.
- No provider is promised to keep nothing. Read the provider's policy before you allow it. People who don't want their audio to leave the server should pick a local model.
- The server follows no redirects when it sends audio, so a provider address that has moved fails instead of sending audio on to a host nobody agreed to.

Provider keys stay on the server and are never written to its logs. The logs name the host, the model and the kind of failure, not transcript text.

## What happens to a recording

A phone that has server transcription on creates the recording with no transcript lines, uploads the audio, and the server queues it. While it waits the recording shows that it is queued or running.

- The server transcribes queued recordings oldest first, one at a time on each instance. Speaker finding and transcription share that one slot.
- If a run fails, the server tries again once on its own, about 30 seconds later. After a second failure the recording shows Failed with the reason, and the person can try again or transcribe on the phone instead.
- On a cluster, each recording is claimed by one instance. A claim lasts two minutes and the instance renews it every 30 seconds, so if an instance stops, another takes the recording over.
- The summary, clean-up and speaker finding start when the lines land, not before.
- `transcript.ready` fires when the server's first lines are saved, not when the recording is created. See [webhooks.md](webhooks.md).

Transcribe again on the phone can send a recording to the server again when its audio is on the server.

## Usage and cost

Server transcription shows in Settings › Usage with the AI calls. Each person sees their own, and admins see everyone's. A local model shows audio time and no cost. A cloud model shows the cost the provider reports, when it reports one.

## Settings the server reads

| Setting | What it does |
|---|---|
| `SCRIBEWORKS_SPEECH_MODELS_PATH` | Folder for the downloaded speech models, one folder per model. Default `/data/speech-models`. |
| `SCRIBEWORKS_BLOB_S3_CONNECTION` | When set, audio and the speech model cache both use this bucket. See [storage.md](storage.md). |
| `SCRIBEWORKS_BLOB_PATH` | Folder for uploaded audio when there is no bucket. Default `/data/blobs`. |
| `SCRIBEWORKS_MODELS_PATH` | Folder for the speaker models. It isn't the speech model folder. |

The switches, the offered models and the default are saved in the server's database and set in Settings › Transcription, not in environment variables.
