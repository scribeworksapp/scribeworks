# Summaries and the AI model

ScribeWorks writes a summary of each recording: an overview, then sections such as key points, decisions and action items,
with a time on every item that has one. The same AI model also does the clean-up of transcripts ([docs/cleanup.md](cleanup.md)).
This page is for whoever runs the server. It covers the model you connect, what happens without one, the settings admins
see and the summary templates.

## What you need to run

An admin adds at least one provider under Settings › AI and picks a model for the Summary task, or for the Default that
every task falls back to. A provider is OpenRouter, a local server such as Ollama or llama.cpp's `llama-server`, or any
other endpoint that speaks the OpenAI chat API. [docs/ai-models.md](ai-models.md) covers adding providers, fallbacks, the
OpenRouter privacy switch, cost and the upgrade from a single endpoint.

Summaries run one at a time, in the order they were queued, so a small local model isn't swamped. If a call fails, ScribeWorks retries it twice. After that the summary shows the reason in
plain words, and Try again carries on from the first part that isn't finished. When the provider itself is down, the
summary waits and tries again every 5 minutes, or runs on the task's fallback ([docs/ai-models.md](ai-models.md)). A transcript that doesn't fit the model's context window is split into parts that do, and the parts are combined at the end, so a small window works but is slower.

### Setting it in the environment

`SCRIBEWORKS_LLM_BASE_URL`, `SCRIBEWORKS_LLM_API_KEY`, `SCRIBEWORKS_LLM_MODEL`, `SCRIBEWORKS_LLM_CONTEXT_TOKENS` and
`SCRIBEWORKS_LLM_TIMEOUT_SECONDS` still work. When the base URL is set, Settings › AI shows a locked Custom provider
named "From environment", and its model is the locked Default. A blank value counts as unset. Keys are stored
encrypted with ASP.NET Core data protection and the page shows only the last four characters, so keep the data volume
together with its key ring (the `-keys` folder beside the database file).

### Where the text goes

The model gets the recording's title, its language, the length and the transcript's lines with their times. If you have tags with a description, it also gets their names and descriptions (see Tags below). When speaker
identification has found more than one person, each line also carries the speaker's name, so action items can name who
took them on. It never gets audio, and ScribeWorks's logs name the host, the model and the kind of failure, never the key or any transcript text. If
the model is a Cloud one, the transcript goes to that provider. Settings › AI shows everyone which model each task uses and whether it is Local or Cloud.

## Running a model yourself with llama.cpp

A model on your own machine keeps every transcript on your network. llama.cpp's `llama-server` is one way to run it.
This is the setup a live ScribeWorks server runs on a 4-vCPU, 8 GB box: Qwen3-4B-Instruct-2507 in Q4_K_M (Apache-2.0),
about 3.1 GB resident at an 8,192-token context.

```yaml
services:
  llm:
    image: ghcr.io/ggml-org/llama.cpp:server-b12375   # a pinned llama.cpp release
    command: >
      -hf unsloth/Qwen3-4B-Instruct-2507-GGUF:Q4_K_M
      --alias qwen3-4b-instruct-2507 --jinja
      -c 8192 -np 1 -t 3
      -fa on -ctk q8_0 -ctv q8_0
      --host 0.0.0.0 --port 8080
    environment:
      - LLAMA_CACHE=/models
    volumes:
      - llm-models:/models
    mem_limit: 3584m
    restart: unless-stopped

  scribe-works:
    environment:
      - SCRIBEWORKS_LLM_BASE_URL=http://llm:8080/v1
      - SCRIBEWORKS_LLM_MODEL=qwen3-4b-instruct-2507
      - SCRIBEWORKS_LLM_CONTEXT_TOKENS=8192

volumes:
  llm-models:
```

`-hf` downloads the model on first start into the `llm-models` volume. Set `-c` and `SCRIBEWORKS_LLM_CONTEXT_TOKENS` to
the same number. `-np 1` stops llama-server dividing its context between request slots, which would leave each request
less room than ScribeWorks thinks it has. `-t 3` was the fastest thread count on four vCPUs, and `-fa on` with the `q8_0`
cache flags keeps memory down. Keep the `llm` service off the public internet: it has no sign-in of its own.

On that box the model reads about 10 tokens a second and writes about 3.5, so an hour-long recording takes tens of
minutes. Each request to the model gets 120 seconds by default. At these speeds a full-size part of a long transcript
takes longer than that, so on a CPU-only box like this one summaries of long recordings fail with "didn't answer within 2
minutes" until you raise the timeout. Set `SCRIBEWORKS_LLM_TIMEOUT_SECONDS` to 600 or more. A GPU
or a hosted model avoids the problem.

`SCRIBEWORKS_LLM_TIMEOUT_SECONDS` reaches only the "From environment" provider. A provider added in Settings › AI always
gets the fixed 120 second timeout, and there is no setting for it yet. To give a slow local model more time, set the
`SCRIBEWORKS_LLM_*` variables so it runs as the "From environment" provider.

## With no model

Nothing breaks. A recording's summary card says "Summaries aren't set up", and the Clean-up card stays hidden. Every request to write a summary or run clean-up answers that no model is set up. Once an admin adds a
provider and a model, new recordings are summarised, and Summarise all (below) catches up the old ones.

## Settings › Summaries

Everyone sees their own default and the address their transcripts go to. Admins also see the rest.

| Setting | Who | What it does |
|---|---|---|
| Model | Admin | Moved to Settings › AI. This page links there instead of holding an endpoint form |
| Summarise automatically | Admin | On by default. Every recording whose transcript has at least 80 words is summarised after upload. Off means a person presses Summarise on a recording |
| Default for new people | Admin | Detect the type, or Always use a template. Applies to anyone who hasn't chosen their own |
| Your default template | Everyone | Detect the type, or one fixed template from those you can use |
| Existing recordings | Admin | Summarise all queues every recording that has no summary yet, newest first, and runs them one at a time. Stop cancels what is still waiting. Recordings under 80 words are left out |

The summary is written in the recording's main language, the one with the most words: a Thai recording gets a Thai summary. A recording that mixes English and Thai gets the summary in whichever has more words. Transcribe again on the phone replaces the transcript on the server and writes the summary again.

## Templates

A template is a list of sections, each with a heading and an instruction, plus free instructions. ScribeWorks adds the
output format, the times and the language itself. Settings › Summary templates lists the server templates, which everyone
can use, and your own, which only you see.

Six come built in: Meeting, Interview, Lecture, 1:1, Voice note and General. General is the fallback when nothing else
fits.

With Detect the type, ScribeWorks first sends the model a sample of the transcript and the "when to use" line of each
template marked for detection, and picks the best fit. When it isn't sure it uses General and says what the top two
guesses were. A person can pick another template on the recording and regenerate. Every version of a summary is kept, with
the template and model that made it, and an earlier one can be restored.

| Who | Can do |
|---|---|
| Anyone | Make personal templates, duplicate any template they can see, edit and delete their own, and try a template on one of their recordings |
| Admin | Also create and edit server templates, move a template between server and personal, and reset a built-in template to its original wording. Built-in templates can't be deleted |

Deleting a template doesn't change the summaries it wrote. They keep their text and the template's name, and anyone whose
default it was goes back to the server's default.

## Tags

Each person keeps their own list of tags in Settings › Tags: up to 50, each with a name, a colour and a description of up to 200 characters. When a recording is summarised, the names and descriptions of your tags go to the model in the same call, and it picks the ones that fit, at most five. There is no second call.

- A tag with no description is never sent to the model. It is only for adding by hand.
- A regenerate replaces every tag on the recording with the model's new choice, including the ones you added by hand. If none of your tags has a description, the model is offered nothing and the recording keeps its tags.
- Adding a tag or changing its description doesn't touch recordings that already have a summary. They pick it up the next time they are summarised, or you add it by hand.
- A long list leaves less room for the transcript. On a small model that means more recordings are summarised in parts.
- Only the owner sees a recording's tags. The exception is webhooks: the `summary.ready` body carries the tag names, for personal and server webhooks alike. See [webhooks.md](webhooks.md).

Settings › Summaries says so when you have at least one tag the model is offered: "The summary model also gets the names and descriptions of your tags, except tags with no description."

## Titles from the summary

The model proposes a title in the same call that writes the summary. The format ScribeWorks adds asks for one first line, `Title: ...`, before the first heading: at most 80 characters, in the transcript's language. ScribeWorks takes that line out of the summary text, trims it, drops quotes and a closing full stop, and cuts it at a word boundary if it runs long. With several parts, only the final merge step asks for it. A reply without the line still makes a summary, just with no suggestion. The title is stored with the summary version, and a hand edit or a restore keeps the title of the version it started from.

A recording nobody named has an automatic name, the source and the time, such as "Phone mic · 18 Dec 11:32". When its summary is ready, ScribeWorks renames it to the model's title. It does this once: after that the recording has a real name, and a regenerate only offers its new title. A recording with no summary, for example one that is too short, keeps its automatic name. When the server starts, it also renames recordings that still have an automatic name and whose summary already has a title.

The phone reads these names when the app opens or comes back to the foreground, and when a live update says one of its recordings changed. A recording renamed on the phone after it was uploaded keeps that name on the phone, and the rename isn't sent to the server.

A name someone typed, and the file name of an imported recording, are never replaced. For those the owner's recording page offers the title, while all of these hold:

- the summary is ready;
- nobody has renamed the recording since it was uploaded (a rename on the web, on the phone or by the `rename_recording` tool all count, and so does Undo after "Use this title");
- nobody chose Not now for this recording;
- the title is not the same as the current one, ignoring case.

"Use this title" is an ordinary rename. Not now is permanent: it is stored on the summary, so the suggestion stays hidden on every device and after a regenerate, and the recording keeps its name. People a recording is shared with never see it.

Recordings renamed before this feature shipped have no rename date, so each can be offered one suggestion. Renaming it, or choosing Not now, ends that.

## Webhooks and live updates

A finished summary updates open screens at once ([docs/live-updates.md](live-updates.md)). `summary.ready` fires when a
summary is written or rewritten ([docs/webhooks.md](webhooks.md)).
