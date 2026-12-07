# Summaries and the AI model

ScribeWorks writes a summary of each recording: an overview, then sections such as key points, decisions and action items,
with a time on every item that has one. The same AI model also does the clean-up of transcripts ([docs/cleanup.md](cleanup.md)).
This page is for whoever runs the server. It covers the model you connect, what happens without one, the settings admins
see and the summary templates.

## What you need to run

One endpoint that speaks the OpenAI chat API. ScribeWorks calls `POST <base URL>/chat/completions` for every request and
`GET <base URL>/models` when an admin tests the connection. It sends the API key, when there is one, as a bearer token.
Anything that serves those two paths works: OpenRouter, OpenAI, Ollama, or llama.cpp's `llama-server`. The base URL
usually ends in `/v1`.

| Setting | What it is |
|---|---|
| Base URL | Such as `https://openrouter.ai/api/v1`, `http://localhost:11434/v1` for Ollama, or `http://localhost:8080/v1` for llama.cpp. Must start with `http://` or `https://` |
| API key | Optional. A local model usually needs none |
| Model | The model name the endpoint knows. The connection test lists what the endpoint offers |
| Context window | How many tokens the model takes in one request. Default 8,192. A transcript that doesn't fit is split into parts that do, and the parts are combined at the end, so a small window works but is slower |
| Request timeout (seconds) | How long to wait for one answer from the model, from 10 to 3,600. Default 120. Raise it for a slow local model |

Summaries run one at a time, in the order they were queued, so a small local model isn't swamped. If a call fails, ScribeWorks retries it twice. After that the summary shows the reason in
plain words, and Try again carries on from the first part that isn't finished.

### Setting it in the environment

Each setting has a variable. Set any of them and it wins over Settings and locks that field there, which then says which
variable set it.

| Variable | Setting |
|---|---|
| `SCRIBEWORKS_LLM_BASE_URL` | Base URL |
| `SCRIBEWORKS_LLM_API_KEY` | API key |
| `SCRIBEWORKS_LLM_MODEL` | Model |
| `SCRIBEWORKS_LLM_CONTEXT_TOKENS` | Context window. Something that isn't a whole number of at least 1 is ignored, and the field isn't locked |
| `SCRIBEWORKS_LLM_TIMEOUT_SECONDS` | Request timeout in seconds. Something that isn't a whole number from 10 to 3600 is ignored, and the field isn't locked |

A blank value counts as unset. Without variables, an admin fills in Settings › Summaries and the values live in the
database. The API key is stored encrypted with ASP.NET Core data protection, and the page shows only its last four
characters. An admin can replace the key or remove it (Remove key on the page); removing it is for a local model that
needs none. A key set by `SCRIBEWORKS_LLM_API_KEY` can't be removed there. Keep the data volume together with its key ring (the `-keys` folder beside the database file), or the stored
key can't be read again.

### Where the text goes

The model gets the recording's title, its language, the length and the transcript's lines with their times. When speaker
identification has found more than one person, each line also carries the speaker's name, so action items can name who
took them on. It never gets audio, and ScribeWorks's logs name the host, the model and the kind of failure, never the key or any transcript text. If
the endpoint is a cloud service, the transcript goes to that service. Settings › Summaries shows everyone the address
their transcripts go to.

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
minutes" until you raise the timeout. Set Request timeout (or `SCRIBEWORKS_LLM_TIMEOUT_SECONDS`) to 600 or more. A GPU
or a hosted model avoids the problem.

## With no model

Nothing breaks. A recording's summary card says "Summaries aren't set up", and the Clean-up card stays hidden. Every request to write a summary or run clean-up answers that no model is set up. Once an admin adds the
endpoint, new recordings are summarised, and Summarise all (below) catches up the old ones.

## Settings › Summaries

Everyone sees their own default and the address their transcripts go to. Admins also see the rest.

| Setting | Who | What it does |
|---|---|---|
| Base URL, API key, Model, Context window, Request timeout | Admin | The endpoint above. The API key field stays empty unless you are replacing the key. Test connection checks the address, the key and the model, then asks the model for one word and reports how long it took and how many parts a one-hour transcript would need |
| Summarise automatically | Admin | On by default. Every recording whose transcript has at least 80 words is summarised after upload. Off means a person presses Summarise on a recording |
| Default for new people | Admin | Detect the type, or Always use a template. Applies to anyone who hasn't chosen their own |
| Your default template | Everyone | Detect the type, or one fixed template from those you can use |
| Existing recordings | Admin | Summarise all queues every recording that has no summary yet, newest first, and runs them one at a time. Stop cancels what is still waiting. Recordings under 80 words are left out |

The summary is written in the transcript's language: a Thai recording gets a Thai summary.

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

## Suggested titles

The model proposes a title in the same call that writes the summary. The format ScribeWorks adds asks for one first line, `Title: ...`, before the first heading: at most 80 characters, in the language of the summary. ScribeWorks takes that line out of the summary text, trims it, drops quotes and a closing full stop, and cuts it at a word boundary if it runs long. With several parts, only the final merge step asks for it. A reply without the line still makes a summary, just with no suggestion. The title is stored with the summary version, and a hand edit or a restore keeps the title of the version it started from.

The owner's recording page offers the title only while all of these hold:

- the summary is ready;
- nobody has renamed the recording since it was uploaded (a rename on the web, on the phone or by the `rename_recording` tool all count, and so does Undo after "Use this title");
- nobody chose Not now for this recording;
- the title is not the same as the current one, ignoring case.

Nothing is renamed automatically. "Use this title" is an ordinary rename. Not now is permanent: it is stored on the summary, so the suggestion stays hidden on every device and after a regenerate. People a recording is shared with never see it.

Recordings renamed before this feature shipped have no rename date, so each can be offered one suggestion. Renaming it, or choosing Not now, ends that.

## Webhooks and live updates

A finished summary updates open screens at once ([docs/live-updates.md](live-updates.md)). It doesn't send a webhook yet:
`summary.ready` is listed in the webhook picker but nothing raises it ([docs/webhooks.md](webhooks.md)).
