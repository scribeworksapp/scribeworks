# Keeping installed phone apps working

The stores update the phone app on one day and you update your server on another. A server change that an installed app can't cope with shows up as a failed upload or a blank screen on someone's phone. CI catches it first: every pull request that can affect the phone runs two checks, and a failure blocks the merge.

1. The API check (`api`). The server writes down the phone's API as an OpenAPI document, `src/contracts/openapi-phone.json`. The check compares it with the document of every supported app build and fails when something a build relies on is gone or has changed shape.
2. The journey check (`journeys`). Each release publishes its own HTTP clients with a scripted walk through the app (sign in, upload, read back, name speakers and so on) as one file. The check runs every supported release's file against the pull request's server. It also runs the pull request's own file against older server images, because people update the app before the server too.

A third check, `spec --check`, fails when the committed document no longer matches the code.

## Run it

From the repository root:

```bash
dotnet tool restore                                         # once: installs OasDelta, the tool that compares documents
git fetch --tags                                            # once: the releases are git tags, app-v<version>
cd src && pnpm install --frozen-lockfile --filter scribe-works-mobile... && cd ..   # once: for the journey file
pnpm --dir src/ScribeWorks.Mobile run journey:build         # this checkout's journey file; rerun after you change the phone's clients
dotnet run --project src/ScribeWorks.AppCompat              # spec --check, api and journeys; all three run even when one fails
dotnet run --project src/ScribeWorks.AppCompat -- journeys --old-servers   # this checkout's app against older servers; needs Docker
```

You can also run one verb: `spec`, `spec --check`, `api`, `journeys` (with `--server <url>` to use a server you already started). Each journey signs in once and a server allows 10 sign-ins a minute, so `journeys` starts a new server after every 10 files. With `--server` it waits about a minute instead. A full run took about 15 seconds on one laptop once built.

| Exit code | Meaning |
|---|---|
| 0 | Passed |
| 1 | A check failed |
| 2 | The check could not run (no baseline file, no Docker, no network, a bad file). It never counts as a pass |

CI runs the same command in the `app-compat` job, followed by `journeys --old-servers`, whenever a pull request touches the server, the phone, the contracts or the checks.

## What is checked

The document holds every action marked with the `phone` group, 47 operations today. For each one the check knows the route, the parameters, the request and reply fields, which fields are required, lengths and ranges, and the closed sets of strings (such as a recording's source kind).

These fail the pull request:

- a route, a field or a response status removed or renamed;
- a request field that became required, or a request value that was removed;
- a new value in a reply's set of strings, unless every supported build copes with it (see [Adding a value to a set](#adding-a-value-to-a-set)).

These pass:

- a new route, a new optional request field, a new reply field;
- a value removed from a set that only replies use, because the app never sends it;
- any change to an action outside the `phone` group, such as the web client's endpoints. The document doesn't change and the check has nothing to compare.

What the check can't see:

- Rules written in C#. The document says a title is 1 to 200 characters. It can't say that two speakers' turns may overlap, or that a second upload with the same external id returns the first one. Only the journey notices these, and only if one of its steps reaches the rule. When you find a break that got past both checks, add a journey step for it.
- The web client, webhooks and MCP. They aren't phone endpoints.
- The admin setup calls and finished summaries or clean-ups. The journey's account is never an admin and its test server has no AI model, so it can't reach them. The API check still covers their shapes.
- The live hub. The journey connects to it and waits for the upload's event, but the document doesn't describe it.

## Which builds are supported

A release is a git tag `app-v<major.minor.patch>` that the Mobile release workflow makes on the commit it built, together with a pre-release of the same name that carries the release's journey file, `app-journey.mjs`. The version's last number is the workflow's run number.

A build is supported for 60 days after its commit, plus any version listed in `also` in `src/contracts/app-support.json`:

```json
{ "days": 60, "also": [] }
```

Builds 14 to 51 went out before the first tag. One frozen document, `src/contracts/app-baseline/openapi-phone.json`, stands for all of them, and the check compares against it while those builds are in support. Builds before 14 used another path and aren't supported. The check can't tell which builds are still installed, because the app only recently started to send its version (the `X-App-Version` header, which the server logs).

The builds before the first `app-v` tag (14 to 51) don't list open values, so `api` counts every set in them as closed. Once the first `app-v` tag's commit is older than the support window in `app-support.json`, those builds are out of support. `api` then stops comparing with the baseline and prints a line saying so, and you can delete `src/contracts/app-baseline/`. From then on, adding a value to an open field passes once every supported release lists it.

Without the tags in your clone, `api` says so and compares the baseline only. Run `git fetch --tags`. A release published without a journey file is listed, and `journeys` says its builds aren't covered.

## Reading a failure

Every failure names the endpoint, what changed, and the builds it breaks. These are real outputs.

A field of the recording page was renamed (`Words` to `WordCount`):

```text
GET /api/recordings/{id}: removed the required property "words" from the response with the "200" status. Breaks the builds before the first tag (14 to 51).
  To accept it on purpose, add this under a `# reason` line to src/contracts/app-accepted-breaks.txt:
  GET /api/recordings/{id} removed the required property `words` from the response with the `200` status
```

A route was renamed:

```text
PUT /api/recordings/{id}/transcript: api path removed without deprecation. Breaks the builds before the first tag (14 to 51).
```

A value the phone sends was removed from a set:

```text
POST /api/vocabulary: removed the enum value "server" of the request property "list". Breaks the builds before the first tag (14 to 51).
```

A request field became required:

```text
POST /api/recordings: the request property "engine" became required. Breaks the builds before the first tag (14 to 51).
```

With release tags in the clone, "the builds before the first tag" becomes the versions, for example `Breaks app 9.9.9.`

A journey step fails when a server answers differently from what that build expects. The pull request changed a rule so that overlapping speaker turns were refused again:

```text
journeys: 1 distinct file(s) against this checkout (http://127.0.0.1:45837/)
  6d49c0f2  builds this checkout  on this checkout: FAILED (26 of 27 steps)
journeys: step 'overlapping speakers' failed on this checkout for builds this checkout: invalid_request (400). Calls: POST /api/recordings 400
```

The step name, the status and the calls it made are what you need. A step after a failed one that needed its result shows `skipped: <what>` and fails too, so read the first failure in the list.

Against an older server image, the same kind of line names the image. The app's client sent a value the `latest` image refuses:

```text
  4c6200a6  builds this checkout  on image ghcr.io/scribeworksapp/scribeworks:latest: FAILED (13 of 27 steps)
journeys: step 'upload' failed on image ghcr.io/scribeworksapp/scribeworks:latest for builds this checkout: Request failed (400). Calls: POST /api/recordings 400
```

`spec --check` fails when you changed a contract and didn't regenerate the document:

```text
spec: src/contracts/openapi-phone.json is out of date. Run `dotnet run --project src/ScribeWorks.AppCompat -- spec` and commit the result.
```

Shapes on older servers: `journeys --old-servers` also compares each reply with the golden shape, so a field added to a reply since the older image was built makes the step fail there (against build 32's image the recording page lacks several newer fields). The shape check runs on older servers too, so a reply field added since the oldest supported release fails there. If the field is on the recording page and the app copes without it, add it to `NEWER_PAGE_FIELDS` in `src/ScribeWorks.Mobile/journey/steps/support.ts`: it may then be missing on an older server, and is still required on this checkout. Use `olderServer` on a step only for an endpoint that older servers don't have.

## Changing an endpoint safely

Add, don't rename. Anything an installed app reads or sends has to keep working for 60 days.

- A new field in a reply is safe. The app ignores what it doesn't know.
- A new field in a request must be optional, with a default that gives today's behaviour when an old app leaves it out. Write it as `string? Notes = null` on the record, not as a required property.
- To rename a field or a route, add the new one, keep the old one answering, and remove the old one once the last build that uses it is out of support. Both names are in the document in between.
- To remove something, wait until no supported build uses it. The check tells you which builds still do.
- To tighten a rule (a shorter maximum, a value no longer accepted), the same applies: an installed app sends what it sends. Rules in C# are caught only by the journey, so read the journey's steps for the call you change.
- After any change to a contract record or a phone action, run `dotnet run --project src/ScribeWorks.AppCompat -- spec` and commit the new `src/contracts/openapi-phone.json`.

## Making a deliberate break

Sometimes you do mean to break something, because no supported build uses it or the product dropped it. Add the line the failing run printed to `src/contracts/app-accepted-breaks.txt`, with a `#` line above it that gives the reason:

```text
# Nothing sends this source kind any more; the last build that did is out of support.
POST /api/recordings removed the enum value `file` of the request property `sourceKind`
```

The check then passes, and the line and its reason show up in the pull request's review. Take the line from the failing run's output exactly, because it's matched as written. The file is for the API check only. A journey failure has no such file: change the journey step or the server.

## Putting an endpoint in the `phone` group

An action is a phone action when the app calls it. Mark it on the action:

```csharp
[ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
[HttpGet("{id:guid}")]
public Task<RecordingPageView> Get(Guid id) => recordings.GetAsync(id);
```

Then, as needed:

- `[PhoneValues("a", "b")]` on a string parameter of a record that the phone reads or sends from a closed set. Write the set here and nowhere else in the contract, so the document carries it. Don't use a validation attribute for this.
- `[StreamedBody("audio/wav")]` on an action that reads its body from `Request.Body`.
- Run `spec` and commit the document.
- Add the call to the phone's client and a journey step that makes it (below).

An action without the group is not a phone action, and `api` ignores it.

## Adding a journey step

The journey is in `src/ScribeWorks.Mobile/journey/`. A step is an object with a `name` and a `run(context)`; it throws when the server answers differently from what this build expects. Put it in `journey/steps/`, add it to the list in `journey/steps/index.ts`, and follow the neighbours:

- Call the server through `context.clients`, the app's own clients, so the step exercises the code that ships. Don't write a request or a path by hand.
- Check the values you sent and the shape of `context.lastReply()` against the golden in `src/contracts/` with `expectShape`.
- Leave what the next step needs in `context.ids`. A step that finds it missing throws `MissingInput`, so it's reported as skipped.
- Use random external ids and no real names, because several journeys can run against one server.
- Build the file with `pnpm --dir src/ScribeWorks.Mobile run journey:build`, run the journey with `dotnet run --project src/ScribeWorks.AppCompat -- journeys`, and run the journey's unit tests from `src/ScribeWorks.Mobile` with `pnpm exec vitest run journey`.

A released file never changes, so a step you add only protects builds from the next release on.

### When older servers don't have the endpoint

The journey also runs against the `latest` image and the oldest supported release's image, and a failure there blocks the pull request. If the app now calls an endpoint those servers don't have, the new step fails against them. Give the step an `olderServer(context)` that checks what the app does when the server lacks the endpoint (for example, that it shows the feature as unavailable and doesn't crash):

```ts
export const exampleStep: Step = {
  name: 'example',
  async run(context) { /* the call, as the new server answers it */ },
  async olderServer(context) { /* what the app does when the endpoint is missing */ },
};
```

`olderServer` runs only under `--old-servers`, after `run` has failed, and the step then passes with the detail `older server`. Once the oldest supported server has the endpoint, delete the `olderServer` part. The app has to cope for real: the check only proves what the check writes down.

## Adding a value to a set

A new value in a reply's set (a new clean-up state, a new source kind) is a break for a build that has never seen it. It is allowed only for fields where the app turns an unknown value into `'unknown'` and shows something safe. The pattern is in `src/ScribeWorks.Mobile/src/core/compat/known.ts`:

```ts
const state = known(['none', 'queued', 'ready'], reply.state); // 'none' | 'queued' | 'ready' | 'unknown'
```

The compiler then forces every `Record` and `switch` over it to handle `'unknown'`. What the app does with it: show the server's own label if the reply has one, otherwise neutral text or a neutral icon; never start, delete or clear anything because of it; give the least access; never send `'unknown'` to the server.

To make a field open:

1. Read it through `known` in the client and handle `'unknown'` on every screen that shows it.
2. List it in `src/contracts/app-open-values.json` as `Schema.property`, in the group it belongs to. Only a field that appears in replies and never in requests may be listed. A field that can't be handled stays in `closed`, with the reason.
3. Add its row to the group's table in `src/ScribeWorks.Mobile/src/core/compat/` (`openValues.recordings.ts`, `openValues.voice.ts` or `openValues.account.ts`). `openValues.test.ts` feeds each listed field the value `a_new_value` and expects `'unknown'` back, and it fails if the file and the tables disagree.

The API check reads `app-open-values.json` at each release's tag. A new value passes only for builds whose release lists the field. Builds that went out without the file, and the baseline, count as closed everywhere, so the first value you add to a set fails until every build that predates the list is out of support or you accept the break on purpose. So add the app's handling first, release it, and add the value to the server once the builds without the handling are out of support.

## When the check can't run

Exit code 2 means a check wasn't able to decide, which is not a pass. The message says what is missing: the baseline file, `dotnet tool restore`, Docker for `--old-servers`, or the network for a release's journey file. Fix that and run it again.
