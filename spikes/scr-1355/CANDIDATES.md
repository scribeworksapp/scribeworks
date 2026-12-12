# Candidates, fixed before any check run (2026-12-13)

Chosen from the tuning sets only. The rule is the story's: a setting replaces today's if it is at least 1 point better on tuning and also better on the check set. For adding speakers after transcription, no more than 1 point worse on words and on speakers. Both check groups count: the planned sets, and `en-fresh`, whose speakers appear nowhere else.

| Model | Main candidate | Why (tuning, error %, today > candidate) |
|---|---|---|
| Parakeet | 15 s, speakers by token times, samples raised to 0.06 | 42.0 > 34.9. Longer caps gain nothing once the empty phrases are fixed |
| SenseVoice | 15 s, speakers by token times, app cutter; second: `floor` cutter on raw audio with phrases merged | 36.1 > 35.3 and 33.8 |
| GigaSpeech 2 Thai | 28 s, speakers by token times; second: the same with the retry | 32.7 > 25.6 and 24.6 |
| Whisper small, English | 15 s cut at turns stays; 28 s is only checked | 28 s at turns gains 0.6, under the bar; pauses only gains 2.7 but puts 12 points more words on the wrong person |
| Whisper small, Thai | 28 s cut at turns, if tuning backs it | tuning still running |
