# SCR-861 mock-ups: speakers found on the phone

Today the phone transcribes a recording and the server finds the speakers later, from the uploaded audio. With SCR-861 the phone does both in one run as soon as the recording is finished. It finds who spoke when first, then transcribes, and cuts each line where the speaker changes. A recording has speakers before it uploads, even offline and even with Upload audio off. The server stores what the phone found and skips its own job. It still finds the speakers when the phone can't, and "Identify again" on the web always runs on the server (D2).

Open [`scr-861-on-device-speakers-mockups.html`](scr-861-on-device-speakers-mockups.html) in a browser to see every screen with its notes, and switch between light and dark. The PNGs in `png/` show the same screens at 2×, in both themes. They follow the brand kit in [`../brand`](../brand/README.md), and they extend the screens from [SCR-2](../scr-2-v1/), [SCR-5](../scr-5-speakers/README.md), [SCR-14](../scr-14-voice-profile/README.md) and [SCR-560](../scr-560-lock-screen/).

The mock-ups were drawn before the spike (SCR-864) reported, so every time shown on a screen is a placeholder. So are the "too slow" limit (S5) and whether lines get a speaker per word or per line.

![Speakers before the upload (P3)](png/p3-speakers-before-the-upload-offline-scr-5-p10-extended-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
|  | How it works (diagram) | `overview-*` |
| P1 | Recordings, with the new stage | `p1-recordings-with-the-new-stage-*` |
| P2 | A recording being processed | `p2-a-recording-being-processed-*` |
| P3 | Speakers before the upload, offline | `p3-speakers-before-the-upload-offline-*` |
| P4 | Changing the number of people after the run | `p4-changing-people-after-the-run-*` |
| P5 | The phone hands speakers to the server | `p5-the-phone-hands-speakers-to-the-server-*` |
| P6 | Settings › Transcription | `p6-settings-transcription-*` |
| P7 | The speaker models download | `p7-the-speaker-models-download-*` |
| P8 | The lock-screen card gets a stage | `p8-the-lock-screen-card-gets-a-stage-*` |
| W1 | A recording whose speakers were found on the phone | `w1-a-recording-whose-speakers-were-found-on-the-phone-*` |
| W2 | Identify again runs on the server | `w2-identify-again-runs-on-the-server-*` |
|  | States S1–S12 | `states-*` |

## What each shows

- **How it works:** the phone decodes the audio, finds the speakers, transcribes with lines cut at speaker changes, and gives each line a speaker. It uploads the text with a speaker number on each line and the turns (D7). The server stores them as found and queues no job. Voice embeddings stay on the phone. A dashed box shows when the server finds the speakers instead.
- **P1:** "Finding speakers 40%" comes before "Transcribing" in the same pill. The bar covers the whole run (D10). A recording that hasn't uploaded already shows its speaker count.
- **P2:** with no transcript yet, the page shows the run as three steps: Found 4 speakers, Transcribing, Upload. Nothing asks how many people there are. Every run starts on Auto (D11).
- **P3:** SCR-5's chips and turns, before anything has uploaded. They're the result, so they aren't drawn dashed (D12). Only SCR-14's "You" keeps its dashed phone mark. The line "Found on this phone · 2 people · Change" is the way into P4.
- **P4:** the only place to set the number of people (D11). It's a sheet with Auto and 1 to 8+. It says where the run happens (this phone, or the server if the audio has left the phone) and what stays (D13). Names follow the voice they were given to (D14), and lines moved by hand stay put.
- **P5:** after two failed tries the phone transcribes without speakers and leaves them to the server (D15). The notice says why.
- **P6:** "Find speakers on this phone" is on by default (D9), set per phone under Transcription (D16), with a Speaker models row. SCR-5's "Identify speakers" stays the account switch.
- **P7:** the two speaker models, about 35 MB together, download with the transcription model on first run, on Wi-Fi unless "Use mobile data" is on (D17). They're the files the server pins: pyannote segmentation 3.0 (`220ad67c`) and 3D-Speaker CAM++ (`53cab20b`) (D4).
- **P8:** SCR-560's lock-screen card starts with "Finding speakers", with a stage line and one bar for the whole run.
- **W1:** a small "Found on phone" tag on the Speakers card, a footer naming the phone and the People setting, and Speakers and People rows in the details panel (D18).
- **W2:** "Identify again" runs on the server. It has a People choice that starts at what the phone found and keeps names and hand fixes by default (D19). It's greyed out when the audio isn't on the server (S9).
- **States:**
  - S1: finding speakers.
  - S2 and S3: paused because the phone is hot or the battery is low.
  - S4: speaker models not downloaded yet.
  - S5: this phone is too slow.
  - S6: a long recording picks up where it stopped (D8).
  - S7 and S8: failed, with and without the audio on the server.
  - S9: Identify again with no audio on the server.
  - S10: changing the number of people when the audio has left the phone.
  - S11: the switch is off.
  - S12: one speaker.

## Decisions drawn

D1–D9 come from the planning session. D10–D19 on these mock-ups were answered on 7 Dec 2026. All are recorded on SCR-861.

| # | Question | Drawn as |
|---|---|---|
| D2 | Server diarization | Kept as the fallback. Identify again always runs on the server |
| D4 | Models | The server's pinned segmentation 3.0 and CAM++ files |
| D5 | Order | Speakers first, then transcription with lines cut at speaker changes |
| D6 | People | Auto by default. D11 removes the "before processing" picker |
| D7 | Upload | A speaker number per line, the speakers block and the raw turns. No embeddings |
| D8 | Long recordings | Locked-sync windows, saved per chunk, picks up where it stopped |
| D9 | Default | On, with a switch in Settings › Transcription |
| D10 | Progress | The stage's name and %, over one bar for the whole run |
| D11 | Where People is set | Only after the run. No picker while recording or before processing |
| D12 | Phone speakers final? | Yes, with a small "Found on this phone" line |
| D13 | Re-run confirm | A sheet that says where it runs and what stays |
| D14 | Names after a re-run | Each follows the new speaker that overlaps its old one most |
| D15 | Giving up | After two tries. The server takes over if it has the audio. Audio is never uploaded automatically |
| D16 | Switch scope | Per phone |
| D17 | Model download | With the first-run model, Wi-Fi unless "Use mobile data" is on |
| D18 | Web label | A tag on the Speakers card, plus rows in the details panel |
| D19 | Identify again | People starts at the phone's. Names and hand fixes are kept |

## Regenerating the PNGs

```sh
CHROME=<chromium-headless-shell> node design/shoot-mockups.mjs design/scr-861-on-device-speakers/scr-861-on-device-speakers-mockups.html
```
