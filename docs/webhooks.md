# Webhooks

A webhook sends a small JSON message to a web address you choose each time something happens to a recording. Use it to
post a line to Slack, file a transcript in Notion, open a Jira ticket or feed ShipLean, without copying anything by
hand. This page covers setting webhooks up, what a receiver gets, and what admins need to know. Slack-formatted
messages are not built yet: ScribeWorks sends JSON, and the recipes below turn it into a Slack post.

## Personal and server webhooks

- A **personal webhook** gets your recordings. Anyone who is approved can add one in Settings › Webhooks.
- A **server webhook** gets every recording on the server. Only admins can add one, under This server.
- Everyone sees the names and hosts of the server webhooks in their own Settings › Webhooks, so nobody's recordings
  leave the server without them knowing.

A personal webhook must use `https` and a public address. A server webhook may use any address, `http` included.

## Add a webhook

1. Open Settings › Webhooks and choose Add webhook. An admin picks You or This server first.
2. Give it a name and the URL, tick the events you want, and choose what a delivery carries (see
   [What a delivery looks like](#what-a-delivery-looks-like)).
3. Save. ScribeWorks shows the signing secret once. Copy it now: afterwards the page shows only `whsec_••••` and the last
   few characters.

The secret looks like this. It is `whsec_` followed by 24 random bytes in base64:

```json
{
  "id": "wh_7Hc2Lq",
  "secret": "whsec_MfKQ9r1lN3Zx0vYc8pB2sH7tJ4eW6aGd"
}
```

To change a secret, open the webhook and rotate it. You can keep the old secret working for 24 hours, so the receiver
can switch without dropping deliveries. While both work, every delivery is signed with both.

The page says what is wrong when it refuses a webhook:

- "Give the webhook a name."
- "The URL must start with https."
- "That address is on a private network. Ask an admin to add it as a server webhook."
- "Pick at least one event."
- "That isn't a URL."
- "That isn't an event ScribeWorks sends."

## The events

| Event | Fires when |
|---|---|
| `recording.uploaded` | The phone creates a recording on the server. |
| `transcript.ready` | A recording's first transcript is on the server. It fires once per recording. When the phone transcribes, that is straight after `recording.uploaded`, when the phone creates the recording. When the server transcribes ([server-transcription.md](server-transcription.md)), the recording is created with no lines, so `recording.uploaded` comes first and `transcript.ready` follows when the server has saved its lines, which can be minutes later. If the phone transcribes such a recording after all, it fires when the phone's lines arrive. Transcribe again, on the phone or the server, replaces the transcript without raising it. |
| `cleanup.ready` | A clean-up run finishes, fully or with some parts failed. A failed run raises nothing, and a run that queues a re-run raises when the re-run finishes. |
| `summary.ready` | A summary is written, or written again. A failed summary raises nothing. |
| `speakers.named` | Someone names or renames a speaker, on the web or through an agent's `rename_speaker`. |
| `recording.deleted` | A recording is deleted. It carries who deleted it, and never any content or links. |

`POST /api/recordings` (201) raises `recording.uploaded` every time, and `transcript.ready` too unless the recording was
created for the server to transcribe. The first audio upload raises no event. So `recording.uploaded` can arrive before the audio does: its `audio` block is always there, but the
audio fetch link answers 404 until the audio arrives. A recording sent with Upload audio off never gets audio.

All six events can be picked. `summary.ready`, `cleanup.ready` and `speakers.named` each add one block to the envelope and
the `recording` block. None of them carries the summary, the clean text or the transcript:

- `summary.ready` adds `summary.template`, the name of the template the summary was written from, or `null` if it has none,
  and `summary.tags`, the names of the tags on the recording when the body is built (an empty list when there are none).
  The tags are the owner's own. A server webhook shows admins the tags on everyone's recordings. Changing a tag by hand
  sends nothing.
- `cleanup.ready` adds `cleanup.mode` (`verbatim`, `light` or `polished`) and `cleanup.state` (`ready`, or `partial` when
  some parts failed).
- `speakers.named` adds `named_by` (who changed the name) and `speaker`: its `id`, its `number` and its new `name`. A
  cleared name comes back as `Speaker N`.

A receiver reads the summary or the clean-up from the recording's `url`.

`webhook.test` is the event of the test delivery (see [Test event](#redeliver-and-the-test-event)). You can't pick it.

## What a delivery looks like

ScribeWorks sends `POST <your url>` with these headers:

```
content-type: application/json
user-agent: ScribeWorks-Webhooks/1.0
webhook-id: msg_2Q9xV7kRZ4mN8pT1
webhook-timestamp: 1796381650
webhook-signature: v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=
scribeworks-event: transcript.ready
scribeworks-attempt: 2
```

- `webhook-id` is the delivery id. It is the same on every try and on Redeliver, so dedupe on it.
- `webhook-timestamp` is Unix seconds at send. It is signed, so an old copy can't be replayed.
- `webhook-signature` follows the [Standard Webhooks](https://www.standardwebhooks.com) scheme. While an old secret is
  still valid it holds two signatures, new first, separated by a space.
- `scribeworks-event` is the event type and `scribeworks-attempt` is the try number.

The body is snake_case JSON. This is a `transcript.ready` delivery with the default, IDs and a link:

```json
{
  "type": "transcript.ready",
  "id": "evt_01JEXK4T9W8K3N2QF",
  "occurred_at": "2026-12-04T10:53:09Z",
  "webhook": {
    "id": "wh_7Hc2Lq",
    "scope": "user"
  },
  "recording": {
    "id": "0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10",
    "title": "Weekly team sync",
    "recorded_at": "2026-12-04T10:00:00Z",
    "duration_s": 2832,
    "source": "Phone mic",
    "owner": {
      "id": "0193c79e-2a11-7c05-8f31-4b7d9e6a1c22",
      "name": "Priya Raman"
    },
    "url": "https://scribe.example.com/recordings/0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10"
  },
  "transcript": {
    "id": "0193c7a1-8e02-7a4f-b6d3-1f5c7e9a2b44",
    "language": "en",
    "words": 6804,
    "fetch_url": "https://scribe.example.com/api/hooks/fetch/CfDJ8Nq3x0wQ7vTzK1mA9yR2pLd",
    "fetch_expires_at": "2026-12-05T10:53:09Z"
  }
}
```

`recording.uploaded` carries the same `transcript` block plus an `audio` block. The audio is never inlined:

```json
{
  "type": "recording.uploaded",
  "id": "evt_01JEXK4T9W8K3N2QF",
  "occurred_at": "2026-12-04T10:53:09Z",
  "webhook": {
    "id": "wh_7Hc2Lq",
    "scope": "user"
  },
  "recording": {
    "id": "0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10",
    "title": "Weekly team sync",
    "recorded_at": "2026-12-04T10:00:00Z",
    "duration_s": 2832,
    "source": "Phone mic",
    "owner": {
      "id": "0193c79e-2a11-7c05-8f31-4b7d9e6a1c22",
      "name": "Priya Raman"
    },
    "url": "https://scribe.example.com/recordings/0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10"
  },
  "transcript": {
    "id": "0193c7a1-8e02-7a4f-b6d3-1f5c7e9a2b44",
    "language": "en",
    "words": 6804,
    "fetch_url": "https://scribe.example.com/api/hooks/fetch/CfDJ8Nq3x0wQ7vTzK1mA9yR2pLd",
    "fetch_expires_at": "2026-12-05T10:53:09Z"
  },
  "audio": {
    "content_type": "audio/mp4",
    "bytes": 22650880,
    "fetch_url": "https://scribe.example.com/api/hooks/fetch/CfDJ8Hk2v5sBt9nWq4cXeJ7uYo1",
    "fetch_expires_at": "2026-12-05T10:53:09Z"
  }
}
```

### The fetch link

`fetch_url` is a link to the transcript or the audio, good for 24 hours (`fetch_expires_at` says when). It needs no
sign-in: the link itself is the key, so treat it like a password. It answers 404 when the link is wrong, older than 24
hours, or when the recording is deleted or opted out. The transcript comes back like this, with a `segments` list that
has the start and end of each line in milliseconds:

```json
{
  "id": "0193c7a1-8e02-7a4f-b6d3-1f5c7e9a2b44",
  "language": "en",
  "words": 6804,
  "format": "text",
  "text": "Okay, let's start with the roadmap for the new year.\nFirst item is the mobile release, which is on track for next week.",
  "segments": [
    {
      "start_ms": 0,
      "end_ms": 4200,
      "text": "Okay, let's start with the roadmap for the new year."
    },
    {
      "start_ms": 4200,
      "end_ms": 9800,
      "text": "First item is the mobile release, which is on track for next week."
    }
  ]
}
```

### Include the text

Turn on "Include the text" for a webhook and `transcript` carries the words themselves, with no fetch link:

```json
{
  "type": "transcript.ready",
  "id": "evt_01JEXK4T9W8K3N2QF",
  "occurred_at": "2026-12-04T10:53:09Z",
  "webhook": {
    "id": "wh_7Hc2Lq",
    "scope": "user"
  },
  "recording": {
    "id": "0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10",
    "title": "Weekly team sync",
    "recorded_at": "2026-12-04T10:00:00Z",
    "duration_s": 2832,
    "source": "Phone mic",
    "owner": {
      "id": "0193c79e-2a11-7c05-8f31-4b7d9e6a1c22",
      "name": "Priya Raman"
    },
    "url": "https://scribe.example.com/recordings/0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10"
  },
  "transcript": {
    "id": "0193c7a1-8e02-7a4f-b6d3-1f5c7e9a2b44",
    "language": "en",
    "words": 6804,
    "format": "text",
    "text": "Okay, let's start with the roadmap for the new year.\nFirst item is the mobile release, which is on track for next week.\n…"
  }
}
```

This saves the receiver a request, and it puts the transcript in every place the delivery lands. That means the
receiver's request logs, any proxy in front of it, and ScribeWorks' own delivery log, which keeps the request body for
30 days. Leave it off unless the receiver needs it, and for a server webhook remember it carries every person's
recordings.

## Check the signature

Anyone can post to your URL. The signature proves the delivery came from your server and wasn't changed on the way.

1. Read the raw body, before any JSON parsing.
2. Join `webhook-id`, `webhook-timestamp` and the body with dots.
3. Take the HMAC-SHA256 of that with your secret (the part after `whsec_`, base64-decoded), as base64.
4. Compare it with each `v1,…` value in `webhook-signature`. There are two while a secret is being rotated.
5. Reject a timestamp more than 5 minutes old, and skip a `webhook-id` you've already handled.

Or use a Standard Webhooks library: `standardwebhooks` on npm and PyPI checks all of this for you. The app shows the same
steps and code in Settings › Webhooks, under Check a signature.

Node:

```js
import crypto from "node:crypto";

// secret: the whole "whsec_…" string from Settings › Webhooks
export function verify(secret, headers, rawBody) {
  const id = headers["webhook-id"];
  const ts = headers["webhook-timestamp"];
  // reject anything older than 5 minutes
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = crypto
    .createHmac("sha256", key)
    .update(`${id}.${ts}.${rawBody}`)
    .digest("base64");

  // two signatures while a secret is being rotated
  return headers["webhook-signature"].split(" ").some((part) => {
    const sig = Buffer.from(part.split(",")[1] ?? "");
    const want = Buffer.from(expected);
    return sig.length === want.length && crypto.timingSafeEqual(sig, want);
  });
}
```

Python:

```python
# Python, with the library
from standardwebhooks import Webhook

event = Webhook(secret).verify(raw_body, headers)  # raises if it's wrong or old
```

C#:

```csharp
using System.Security.Cryptography;
using System.Text;

public static class WebhookSignature
{
    // secret: the whole "whsec_…" string from Settings › Webhooks
    // headers: the request headers; rawBody: the body exactly as received, before any JSON parsing
    public static bool Verify(string secret, IDictionary<string, string> headers /* look names up case-insensitively */, string rawBody)
    {
        var id = headers["webhook-id"];
        var ts = headers["webhook-timestamp"];
        // reject anything older than 5 minutes
        if (!long.TryParse(ts, out var sent) || Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - sent) > 300) return false;

        var key = Convert.FromBase64String(secret.StartsWith("whsec_") ? secret["whsec_".Length..] : secret);
        using var hmac = new HMACSHA256(key);
        var expected = Encoding.UTF8.GetBytes(
            Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes($"{id}.{ts}.{rawBody}"))));

        // two signatures while a secret is being rotated
        foreach (var part in headers["webhook-signature"].Split(' '))
        {
            var pieces = part.Split(',', 2);
            if (pieces.Length != 2) continue;
            var sig = Encoding.UTF8.GetBytes(pieces[1]);
            if (CryptographicOperations.FixedTimeEquals(sig, expected)) return true;
        }
        return false;
    }
}
```

## Retries, failing and being turned off

A receiver succeeds when it answers with a 2xx status within 10 seconds. ScribeWorks never follows a redirect.

- A try that fails is tried again after 1 minute, 1 hour and 6 hours: four tries in all. The first failed try turns the
  webhook's pill to Failing. Retries carry on, and the delivery shows "Retrying at 17:39 UTC" until it works or runs
  out of tries, when it shows Failed.
- A delivery that works clears the failing state.
- A delivery that used all four tries and failed counts as one failure. After 10 failed deliveries in a row, the webhook
  turns itself off. Redeliveries and test events never count.
- When a webhook is turned off, its owner sees a banner on every web page until the owner opens the delivery log or
  closes the banner. Once the receiver is fixed, open the delivery log (for admins and server webhooks, Settings ›
  Server webhooks) and choose Turn on. Events raised while it was off are not sent for it afterwards.
- Retry now, in the delivery log, tries every waiting retry straight away.

## The delivery log

Each webhook has a delivery log under Deliveries: every delivery with its time, event, recording, HTTP status, how many
tries it took and its status. Open one to see the headers and body that were sent and what the receiver answered, up to
the first 4 KB of each reply. The log shows 25 rows at a time with Load more, and can be narrowed to Failed, Retrying or
Skipped. "Deliveries are kept for 30 days", then they are deleted, bodies included.

### Redeliver and the test event

- **Redeliver** sends a delivery again, with the same `webhook-id`. If it works, the failing state clears. If it fails,
  it is not tried again and doesn't count towards the 10.
- **Send test event** sends the event you choose for a made-up recording, with `"test": true`. The body's `type` and the
  `scribeworks-event` header are the event you chose, and the log row says `webhook.test`. A test never changes the
  webhook's state.

```json
{
  "type": "transcript.ready",
  "id": "evt_01JEXK4T9W8K3N2QF",
  "occurred_at": "2026-12-04T10:53:09Z",
  "webhook": {
    "id": "wh_7Hc2Lq",
    "scope": "user"
  },
  "recording": {
    "id": "0193c7a1-0000-7000-8000-000000000001",
    "title": "Test recording",
    "recorded_at": "2026-12-04T10:00:00Z",
    "duration_s": 60,
    "source": "Phone mic",
    "owner": {
      "id": "0193c79e-2a11-7c05-8f31-4b7d9e6a1c22",
      "name": "Priya Raman"
    },
    "url": "https://scribe.example.com/recordings/0193c7a1-0000-7000-8000-000000000001"
  },
  "transcript": {
    "id": "0193c7a1-0000-7000-8000-000000000002",
    "language": "en",
    "words": 120,
    "fetch_url": "https://scribe.example.com/api/hooks/fetch/CfDJ8Tt1z4eSt7kQw2rUa5mXb8c",
    "fetch_expires_at": "2026-12-05T10:53:09Z"
  },
  "test": true
}
```

## Keep one recording out

Every recording has a "Send to webhooks" switch, on by default. Turn it off on the recording's page on the web, or in
its menu on the phone, and neither personal nor server webhooks get it. Before the phone uploads a recording, the
choice is kept on the phone and sent with the upload. ScribeWorks checks the switch again before every try, retries
and redeliveries included, so a delivery that was waiting for a retry becomes "Skipped · opted out". Turning it off
also stops the fetch links of that recording working.

## Recipe: a Slack line through Zapier

You need a Zapier account and a Slack channel.

1. In Zapier, make a Zap. For the trigger, choose Webhooks by Zapier and the event Catch Hook. Zapier shows a URL.
2. In ScribeWorks, add a webhook with that URL and tick only `transcript.ready`. Keep the default, IDs and a link.
3. Choose Send test event, and pick `transcript.ready`. Back in Zapier, choose Test trigger. It finds the test body.
4. Add a Slack action, Send Channel Message. Write the message from the fields of the body, for example: `New
   transcript: <recording title> (<words> words) <recording url>`. Use `recording.title`, `transcript.words` and
   `recording.url`.
5. Publish the Zap, then record something on the phone. The line appears in the channel when its transcript arrives.

To post the text itself, add a Webhooks by Zapier action, Custom Request, before the Slack step: a GET to
`transcript.fetch_url`. Use its `text` field in the message, and do it within 24 hours of the delivery.

## Recipe: a Slack line through n8n

You need an n8n instance that ScribeWorks can reach over https, or a server webhook if n8n is on a private address.

1. In n8n, add a Webhook node. Set the method to POST and copy its Production URL.
2. In ScribeWorks, add a webhook with that URL, tick only `transcript.ready`, and choose Send test event.
3. In n8n, run the Webhook node once with Listen for test event, and send the test event again. The body shows up.
4. Add a Slack node, Send a message. Write the message from the body with expressions, for example
   `New transcript: {{ $json.body.recording.title }} ({{ $json.body.transcript.words }} words) {{ $json.body.recording.url }}`.
5. Activate the workflow. n8n checks no signature on its own: add a Code node after the Webhook node with the Node
   example above if the URL could be guessed.

To post the text, add an HTTP Request node between the two, a GET to `{{ $json.body.transcript.fetch_url }}`.

## For admins

### Private addresses

Personal webhooks can only reach public addresses. ScribeWorks resolves the host name itself before every send and
connects only to a public address, so a name that later points at a private address is refused. Loopback, private,
link-local, carrier-grade NAT, unique-local, multicast, unspecified and reserved ranges all count as private, and an
IPv4-mapped IPv6 address is judged by its IPv4 part.

Members can't use them because a webhook runs from inside your network: a member who could point one at
`10.0.0.5` could make the server reach internal systems. An admin who needs one adds it as a server webhook, which
may use any address and `http`. Server webhooks get every recording, so review the Content column ("IDs and a link" or
"With the text") when you add one. `summary.ready` also carries the names of each owner's tags, so a server webhook shows
you the tags on everyone's recordings.

### More than one server: `SCRIBEWORKS_REDIS_URL`

By default the event queue and the retry schedule live in the server's memory, which is right for one instance. With
more than one instance, set `SCRIBEWORKS_REDIS_URL` so the instances share the queue and each event is delivered once.

Without Redis, a normal restart loses nothing. Nothing is marked Failed at start-up: waiting retries go back on
the schedule from the delivery log, and events still queued at shutdown are saved to `pending-events.jsonl` beside the
database and re-queued at start. A server that is killed instead of stopped can lose the events in its queue and the
try it was sending. Redeliver covers that. With Redis, none of this runs.

### The public address

Links in deliveries (`recording.url` and the fetch links) start with `SCRIBEWORKS_PUBLIC_URL`, or with the address of the
request when it isn't set. Behind a proxy, set it.
