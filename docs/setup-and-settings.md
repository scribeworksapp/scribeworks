# Setup and Settings on the phone

What the phone app does the first time someone signs in, the "Finish setting up" card that follows, and how Settings is
laid out. For the speech models and the language list, see [speech-models.md](speech-models.md). The device-check script
for all of this is in [phone-design-checks.md](phone-design-checks.md#first-run-setup).

## First-run setup

The setup wizard opens straight after the first sign-in on a phone. It is stored on the phone, not the account, so a new
phone gets it again. A phone that was already signed in before the wizard shipped doesn't get it; see the card below.

Every person gets these steps, in this order:

1. Welcome. "Set up" starts the wizard. "Not now" closes it and goes to Recordings.
2. Languages: "Which languages do you speak in recordings?" The list starts with the phone's own language switched on.
3. Speech model: "Which speech model should this phone use?" The step marks a best fit for the languages in the list.
   "Download now" is on by default, and the download carries on after the wizard closes. See
   [speech-models.md](speech-models.md#recording-languages-and-speech-models) for the models.
4. Permissions: Microphone, Notifications and, on Android, Run in the background. The step explains each one before the
   system asks.
5. Upload and privacy ("What leaves this phone"): the Upload audio and Use mobile data switches.
6. "You're set up". It lists what was chosen. "Record a test" records 30 seconds, saved as "Test recording" like any other
   recording, and you can delete it. "Later" closes the wizard and records nothing.

Admins can get two more steps after Upload and privacy:

- AI provider ("Where should clean-up and summaries run?"). It shows while the server has no AI provider and the server's
  environment sets none. Choices are OpenRouter, a model server you run, or setting it up later on the web.
- Who can join. It shows while sign-in is Google, the environment doesn't set both parts of sign-up, and no admin has saved
  the choice yet.

A step the server already settled is left out. On the phone the two admin steps come only while the AI provider step
shows, so an admin sees six, seven or eight steps.

Every step before the last has "Skip" and a close cross. The cross asks "Stop setting up?" with "Keep going" and "Stop for
now". Stopping puts the steps that weren't reached on the card.

## The "Finish setting up" card

The card sits on Recordings. It lists what is still open, each with a short line, and it can be dismissed.

- After the wizard: the core steps that were skipped, or not reached, marked Recommended. Then these, without the mark:
  Clean-up, Speakers and your voice, Vocabulary and Quick start.
- A speech model that failed to download, or that never started, comes first, with Retry or Download.
- A microphone that is not allowed keeps Permissions on the card, however the step ended.
- A phone that was already signed in before the wizard shipped gets no wizard. It sees the card only when a core step is
  unset: no language switched on, or no speech model. It lists those items only.

Settings › About & help has "Run setup again", which opens every step with your current choices. When the card was
dismissed and something is left, it also has "Finish setting up", which brings the card back.

## Settings

Settings opens on a "Search settings" box and the account card, then a list of eight groups. Typing in the box lists the
matching rows, with the match highlighted, and a switch in a result works in place. A group's line turns red when
something needs you, such as "Microphone not allowed" or "No speech model yet".

| Group | What is in it |
|---|---|
| Languages & transcription | Languages you record in, Speech model, Transcribe on your server (when your server offers it), Vocabulary |
| Speakers & voice | Find speakers on this phone, Speaker models, Voice profile |
| Clean-up & summaries | Clean up new recordings, Default mode, Show first, AI on your server |
| Recording | Permissions, Start from the lock screen, Buttons and shortcuts, Lock-screen card, Haptics |
| Processing & upload | When to transcribe, Start while recording, While the phone is locked, Only while charging, Upload audio, Use mobile data, Keep audio on phone, What leaves this phone |
| Connections | Agents, Webhooks |
| Account & server | Server, This phone, Sign this phone out, Role, Shared with you, Who can join (admins) |
| About & help | Run setup again, Finish setting up, Guides, Send feedback, Version, Open-source licences, Speech model credits |

The account card at the top opens Account & server. Sign this phone out is there.

Admins can do two things from the phone that used to need the web. Who can join (under Account & server) sets "People you
approve" or "Only people you invite", and the allowed domains. A part the server's environment sets shows "Set by the
server's environment" and can't be changed there; see [people.md](people.md). AI on your server (under Clean-up &
summaries) connects a provider while the server has none, with an OpenRouter key or the address of your own model server
and the switch "Only hosts that don't keep the text". Once a provider exists, changes are made on the web; see
[ai-models.md](ai-models.md).

**When to transcribe** and **Start while recording** sit together at the top of Processing & upload (Settings › Processing & upload, and the optional When it runs step of setup). **Start while recording** is off by default and says `Results are ready sooner after you stop.` with `Uses more battery while you record.` on Android or `Works while ScribeWorks is on the screen.` on iPhone. It is greyed out, with the reason, when the selected speech model is Whisper or the phone reports under 5 GB of memory. When it is on, **When to transcribe** reads `Starts while you record, finishes after you stop`. What it does is in [process-while-recording.md](process-while-recording.md).

Where each row is in the code: `src/ScribeWorks.Mobile/src/settings/registry.ts`. The wizard is in
`src/ScribeWorks.Mobile/src/setup/`, and its card rule is `src/ScribeWorks.Mobile/src/core/setup/cardItems.ts`.
