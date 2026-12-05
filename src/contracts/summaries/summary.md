## Overview
The team agreed to ship the Android beta to 20 testers on Monday and to move the iOS build a week later. Most of the time went on the bug that imports WhatsApp audio twice, and on who covers support while Dana is away.
## Key points
- The Android build is ready apart from the import bug. [04:12]
- WhatsApp renames a file each time it's shared, so the import sees a new file and copies it again. [09:30]
## Decisions
- Ship the Android beta to 20 testers on Monday 8 Dec. [12:18]
- Match imports on a hash of the audio, not the file name. [10:55]
## Action items
- **Marco:** Fix the duplicate-import bug and add a test with a renamed file, by Thursday. [11:20]
- **No owner said:** Write the welcome email for testers. [24:05]
