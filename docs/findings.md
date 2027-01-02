# Feature counts

ScribeWorks counts which features people use in the web app and which tools their agents call over MCP. The counts go to [ShipLean](https://github.com/ShipLean/ShipLean), where the people who make ScribeWorks read them to decide what to build next. Counting is on from the first start. Admins see a notice about it until one of them puts it away, and can turn it off for the whole server. The phone app isn't counted.

Two packages from [ShipLean/findings](https://github.com/ShipLean/findings) do the work: `@shiplean/findings` in the web app and `ShipLean.Findings.Mcp` on the server. They send in the background, about 10 seconds after the first use. A batch that fails is dropped, and no page or tool call waits for it.

## What is sent

| | From the web app | From an agent's tool call |
|---|---|---|
| Name | the feature, from the list below | the tool, such as `list_recordings` |
| When | yes | yes |
| Server | the address in the browser | the host of `SCRIBEWORKS_PUBLIC_URL`, or of the extra public URL the call came to. With neither set, the host of the request |
| Person | their ScribeWorks id, a random GUID. The collector keeps only a hash of it | the same id |
| Extra | the tags below | whether the call worked, how long it took, and the agent's name and version |
| Added by the request itself | browser, system, kind of device and language are kept. The IP address is seen and not kept | |

Recordings, transcripts, summaries, titles, search words, names, email addresses, and a tool call's arguments and results are never sent.

## Turning it off

An admin uses the switch in Settings › Feature counts. It applies to the whole server and is kept in the database. Tool calls follow it at once, on every instance. A page that is already open keeps counting until it is loaded again, except the page the switch was changed on.

An operator can set `Findings__Enabled=false`. That wins over the switch, which then shows as off and locked.

To send the counts to your own ShipLean, set `Findings__Collector` to its `/v1/findings` address. The web app uses it too. A proxy that adds a content security policy has to allow that address, `https://shiplean.app` by default, in `connect-src`.

## What the web app counts

| Name | When | Tags |
|---|---|---|
| `recording.opened` | a recording's page is shown | `access`: `owner` or `viewer` |
| `recordings.searched` | a search is started in the list | |
| `recording.renamed` | a new title is saved | |
| `recording.tagged` | a tag is put on a recording | |
| `recording.shared` | a person is added, or the link is opened to the server | `with`: `people` or `server` |
| `recording.downloaded` | a download link is clicked | `what`: `audio`, `transcript` or `summary`; `format` |
| `summary.requested` | a summary is asked for, again included | |
| `cleanup.requested` | a clean-up is asked for | |
| `transcription.requested` | the server is asked to transcribe a recording | |
| `transcript.corrected` | a corrected line is saved | |
| `speaker.named` | a speaker gets a name | |
| `vocabulary.added` | a word is added to a vocabulary | |
| `settings.opened` | a Settings section is shown | `section` |

## Adding one

Call `track('thing.done')` from `src/ScribeWorks.Client/src/findings/track.ts`, or wrap the API call in `counted('thing.done', …)` to count it only when it succeeds. Add the name to the table above. A new MCP tool is counted with no change.

Names and tags come from fixed lists in the code. Never put in one anything a person typed.

Tests must not reach the real collector. `TestAppFactory` and the app-compatibility server send to `http://127.0.0.1:9`, where nothing listens, and component tests answer the collector with `page.route`.
