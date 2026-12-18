# People, sign-up and sharing

This page is for admins. It covers how new people get into ScribeWorks, how you invite and approve them, what the two roles
can do, and how recordings are shared. Admins manage people in Settings › People. Anyone can share their own recordings.

Sign-up modes, allowed domains and invites apply to Google sign-in. Behind an identity proxy the proxy decides who arrives,
new people are approved on their first visit unless `SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL` is `true`, and inviting is
switched off ([docs/identity-proxy.md](identity-proxy.md)).

## Who gets in

The first time someone signs in with Google, ScribeWorks checks these in order and stops at the first that fits.

1. They hold a valid invite link and sign in with the email it was made for. They are approved at once, with the invite's role.
2. Their email is `SCRIBEWORKS_ADMIN_EMAIL` and no approved admin exists yet. They become an approved admin.
3. Their email's domain is in `SCRIBEWORKS_ALLOWED_DOMAINS`. They are approved at once, as a member.
4. The server is invite only (`SCRIBEWORKS_SIGNUP_ENABLED=false`). They are turned away with a page saying they need an
   invite.
5. Otherwise they are added to the list as waiting, and see a Pending page until an admin approves them.

A person already on the list signs in with the state they have: approved people in, rejected people refused.

| Setting | Effect |
|---|---|
| `SCRIBEWORKS_SIGNUP_ENABLED` | Only `false` means invite only. Unset or any other value, a typo such as `no` included, means approval |
| `SCRIBEWORKS_ALLOWED_DOMAINS` | Comma-separated, such as `example.com, example.org`. Case doesn't matter, and the domain is written without `@`. A subdomain such as `eng.example.com` has to be listed itself |

Admins change both in Settings › People on the web, or in the phone's setup and Settings (the first admin is offered it
as the Who can join step). ScribeWorks stores what an admin saves. The variables give the starting value: a variable that is
set wins over anything saved and locks that part, so it shows as set by the environment and can't be changed in the app. To
change a locked part, edit the server's environment and restart. Unset variables leave the part to the admins; until one
saves it, a server is in approval mode with no allowed domains. Allowed domains work on invite-only servers too, so use them
for a company address without opening the door to everyone.

## Approving people

Settings › People lists everyone, waiting people first. Admins see a count on the People tab and a live update when someone
new is waiting. Approve lets them in, and the Pending page moves on by itself. Reject turns an account off, in any state: that
person can't sign in, and every agent they connected is revoked ([docs/mcp.md](mcp.md)). Approving a rejected person lets
them back in.

## Roles

| Role | Can |
|---|---|
| Member | Record, read and share their own recordings, and use the settings that are personal: phones, vocabulary, clean-up, summaries, templates, agents and webhooks |
| Admin | Everything a member can, plus Settings › People, Sign-in, Storage, Transcription and Server webhooks, the AI models in Settings › AI, the summary templates, the server vocabulary, Settings › Voice profiles (the switch, the policy address and how many people have a profile), and the switch for agent access |

An admin can change anyone's role in Settings › People. Two guards stop the server being left with nobody in charge: you
can't reject yourself, and you can't demote or reject the only approved admin. Both answer with a 409.

### The first admin

`SCRIBEWORKS_ADMIN_EMAIL` names the person who becomes an approved admin the first time they sign in. It counts only while
no approved admin exists, so it is how you start a new server, and it does nothing afterwards. It works on an invite-only
server. Unset means nobody becomes an admin by signing in.

### The app-store review account

Apple and Google review the phone app by signing in to a real server, and they have no Google account to use. Set
`SCRIBEWORKS_TEST_USER_EMAIL` and `SCRIBEWORKS_TEST_USER_PASSWORD` and that one email can sign in with that password. The
sign-in page shows **Sign in with email** under the Google button, and the phone app signs in through that page as it does
for Google.

- At startup the server creates the person as an approved member named "App Review", or approves them if they are waiting.
  They show in Settings › People like anyone else.
- Reject them in Settings › People to turn the password off without a restart. Approve them again to turn it back on.
- A password never opens an admin session: if you make the account an admin, its password stops working.
- Each address gets 10 tries a minute, right or wrong. Every refusal answers the same way, whatever was wrong.
- Neither value is stored or logged. Change the password in the environment and restart.
- Set both or neither: with one set, the server logs a warning and password sign-in stays off. It is also off behind an
  identity proxy.

## Invites

Choose Invite in Settings › People, paste up to 50 email addresses, pick a role (member or admin) and create the links.

- Each email gets its own link, valid for 7 days and usable once. ScribeWorks shows the links once and stores only a hash,
  so copy them before you close the dialog. ScribeWorks doesn't send email, so you send each link yourself.
- The link is `<server>/invite/<token>`, built from `SCRIBEWORKS_PUBLIC_URL`.
- The person has to sign in with the Google account for the invited email. Another account is refused, and the link stays
  usable.
- An email that is already approved is skipped. Inviting an email that already has an open invite cancels the old one.
- Re-issue gives an open invite a new link and a new 7 days. Cancel kills it.
- Someone who is waiting for approval, or was rejected, and then uses an invite is approved with the invite's role. Someone
  already approved keeps the role they have.

## Sharing recordings

A recording belongs to the person who made it. The owner opens Share on a recording to choose who else can open it. Sharing
only ever gives view access.

| Who can open it | How |
|---|---|
| Named people | The owner searches for approved people by name or email (two characters or more) and adds them. The recording appears in their list |
| Anyone on this server with the link | The owner switches the link to "Anyone on this server with the link". They must be signed in and approved. Opening it adds it to their list |
| Anyone, signed in or not | Not available. The option shows as turned off, and the server refuses it |

Viewers can read the transcript, play the audio and download the transcript. Only the owner can download the audio, rename,
share or delete the recording. A viewer can remove it from their own list, and it comes back if they open the link again.
Removing a named person, or stopping sharing, ends their access, and a deleted recording disappears for everyone. Recordings
shared with someone are not available to the agents they connect ([docs/mcp.md](mcp.md)).

The share link is `<server>/recordings/<id>`, built from `SCRIBEWORKS_PUBLIC_URL`.
