# AI models and providers

ScribeWorks sends transcript text to an AI model to write summaries ([docs/summaries.md](summaries.md)) and to clean up
transcripts ([docs/cleanup.md](cleanup.md)). This page is for whoever runs the server. It covers how an admin adds
providers, how each task gets a model and a fallback, what happens when a provider is down, and where tokens and cost
show up. These models only ever get transcript text; the audio of a recording reaches a provider only through a cloud speech
model, which is separate and off by default: see [server-transcription.md](server-transcription.md#cloud-models-and-consent).

## Who configures it

Only admins configure AI, and only at server level. Everyone else gets a read-only Settings › AI: the privacy note and
the model each task uses. People can't bring their own keys.

Admins are made in Settings › People, which [docs/people.md](people.md) describes: an admin picks Make admin on a member,
and Make member takes it back. The last admin can't be demoted. Settings › AI adds no roles of its own.

## Providers

A provider is a place that serves models. An admin adds one under Settings › AI, picks which of its models to enable,
and can remove it later. A removed provider is soft-deleted, so the calls it made stay in Usage. A provider can't be
removed while a task still uses one of its models.

| Kind | Use it for | How to add it |
|---|---|---|
| OpenRouter | Cloud models from many makers behind one key | Paste the OpenRouter key. ScribeWorks checks it, shows the credit and the key's limit, and lists the models and their prices. Tick the ones to enable |
| Local server | A model on your own machine or network, such as Ollama or llama.cpp's `llama-server` | Enter the server's address. ScribeWorks asks it what models it has and lists them. Tick the ones to enable. If the server can't list its models, the add fails with a message saying so |
| Custom | Any other endpoint that speaks the OpenAI chat API | Enter the base URL, an optional key and the model names |

Adding a provider fails if the address isn't a valid URL, if the key is refused, or if no model is ticked.

Model lists refresh by themselves: a local server's every 10 minutes, and OpenRouter's list and prices once a day. Find
models and Refresh on the page refresh them on demand. If a model disappears from its provider, every task that used it
shows "Pick a model" and runs its fallback until an admin chooses another.

Keys are encrypted with ASP.NET Core data protection and never leave the server. The page shows only the last four
characters. Keep the data volume together with its key ring (the `-keys` folder beside the database file), or the stored
keys can't be read again.

## Setting up from the phone

An admin can add the server's first AI provider from the phone's setup, without opening the web app. This is offered only
while the server has no provider. The phone asks for a few things: OpenRouter with its key, or a model server you run with
its address, and whether to use only hosts that don't keep the text (the switch in [The OpenRouter switch](#the-openrouter-switch)).

The server then adds the provider and picks the models itself:

- **OpenRouter.** Clean-up and Summary each have a short ordered list of recommended models in the server's code. The server
  takes the first one OpenRouter lists that the privacy switch allows. If none is listed, it takes the cheapest allowed
  model with a window of at least 32,000 tokens.
- **A model server you run.** The server takes the first chat model the server lists, for both tasks.

Default and Clean-up get the Clean-up pick, and Summary gets the Summary pick. The privacy switch is saved as the admin
chose. If the key is refused, the server can't be reached or no model is usable, nothing is kept: the provider is removed
again and no task is changed. Tuning the picks, testing models and adding more providers stay on the web, under Settings › AI.

## Local and Cloud

Every provider is marked Local or Cloud. The admin sets it when adding the provider; ScribeWorks never guesses it from the
address, because it can't tell where a URL runs. Local means the text stays on your network. Cloud means it goes to
another company's server.

**A task on a Local model never falls back to a Cloud one.** Saving a Local primary with a Cloud fallback is refused. This
rule has no exception and no setting.

## Which model does what

Settings › AI has three rows:

| Task | What it runs |
|---|---|
| Default | The model any task uses when it has no model of its own. It is required |
| Summary | Writing summaries. The Detect the type step uses the same model |
| Clean-up | Cleaning up transcripts |

Each task has a model and an optional fallback. Leave a task's model empty and it uses the Default. A task can use any
enabled model of any provider.

### Regenerating with another model

A summary can be regenerated with a different model. Anyone who can regenerate a summary chooses from the models the
server already uses (each task's model and fallback, local ones first, with the cost shown). Only admins get Pick another
model, which opens the full picker. A pick applies to that one run and has no fallback.

## The OpenRouter switch

OpenRouter forwards each request to one of several hosts, and some of them keep the text. Settings › AI has a server-wide
switch to use only hosts that don't. It is on by default. An admin can turn it off.

ScribeWorks gets the answer from OpenRouter's public Zero Data Retention list (`/api/v1/endpoints/zdr`). With the switch
on, the model picker shows only models that have a host on that list, says how many it hid, and every OpenRouter call
asks for `data_collection: deny` and `zdr: true`. OpenRouter's model list has no per-host retention field of its own, so
the Zero Data Retention list is the only source.

## Fallbacks and waiting

A task switches to its fallback when its primary model fails at the provider level: the provider is unreachable, the key
is refused, the account has no credit (HTTP 402), or the model is gone. The task then stays on the fallback for the rest
of that run.

Timeouts, server errors, rate limits and bad answers don't trigger the fallback. They go through the retries summaries and
clean-up already have, and then fail as they do today.

When a task has no fallback, or the fallback fails at the provider level too, the task waits. The recording shows
"Waiting for <provider>", ScribeWorks retries every 5 minutes, and admins see a banner about the provider. A waiting task
carries on by itself once the provider answers. A local task waits rather than falls back to a Cloud model.

A recording's AI card says which model made each result, and marks one made by a fallback.

## Environment variables

`SCRIBEWORKS_LLM_BASE_URL`, `SCRIBEWORKS_LLM_API_KEY`, `SCRIBEWORKS_LLM_MODEL`, `SCRIBEWORKS_LLM_CONTEXT_TOKENS` and
`SCRIBEWORKS_LLM_TIMEOUT_SECONDS` still work ([configuration.md](configuration.md) lists them). When
`SCRIBEWORKS_LLM_BASE_URL` is set, Settings › AI shows a locked Custom provider named "From environment", and its model is
the locked Default. Admins can't edit or remove that provider, but they can still add other providers and set a model and
fallback for Summary and Clean-up.

`SCRIBEWORKS_LLM_TIMEOUT_SECONDS` applies only to that "From environment" provider. A provider added in Settings › AI
always gets a fixed 120 second request timeout, and there is no per-provider setting yet.

## Upgrading from a single endpoint

If you saved an endpoint in Settings › Summaries before this feature, the upgrade turns it into a Custom provider named
"From setup", with its model as the Default. Nothing changes until an admin edits it. It is marked Cloud, because
ScribeWorks can't tell where the URL runs. If it points at a model on your own network, an admin can change it to Local.

The endpoint form in Settings › Summaries goes away: that page links to Settings › AI instead, and Clean-up settings show
the model the Clean-up task uses.

## Speech models

Settings › AI shows how many cloud speech models each provider has on offer, such as "2 speech models". They are added, offered and allowed
in Settings › Transcription, not here, and an admin must switch on Allow cloud speech models there before any audio goes to a provider.
The OpenRouter switch below also applies to them. A Local server provider has no speech models to add. A recording queued for a
model on the server never falls back to a cloud model. See [server-transcription.md](server-transcription.md).

## Cost and Usage

Every call records its tokens in and out, the model, and whether a fallback made it. Cost comes from what the provider
reports when it reports one, from the model's listed prices otherwise, and is "free" on a Local model.

- Everyone sees tokens and cost on their own recordings, on the recording's AI card.
- Settings › Usage shows each person their own use by month. Admins see the whole server by month, task and person, and
  can export every call as CSV.
- Nobody sees another person's cost unless they are an admin.

ScribeWorks sets no budget or spend cap. Settings › AI shows an OpenRouter key's credit and limit; set the limit on
OpenRouter itself.

The phone shows the server's models read-only, as Local or Cloud, plus the model details of each recording. The one thing
it writes is the first-provider setup above.

## Where the text goes

Each call sends only the transcript text, with the title, language and timestamps for summaries, and the vocabulary for
clean-up. The server's logs name the provider, host, model and kind of failure, never a key or transcript text. A cloud speech model is the one case where audio goes out: each phrase of a recording is sent
to that model's provider, and only for people who agreed to it. See [server-transcription.md](server-transcription.md#cloud-models-and-consent).
