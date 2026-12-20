const LINES: Record<string, string> = {
  checklist_required: 'Tick all four before you turn shared matching on.',
  places_required: 'Keep at least one place, and no more than 50 of up to 60 characters each.',
  invalid_request: 'Check the places and try again.',
  voice_profiles_off:
    'Voice profiles are off, so shared matching can only be changed once they are on.',
};

const FALLBACK = "Couldn't save. Try again.";

// The line for a failed shared-matching save: the sentence of the code the server answered with.
export function sharedErrorLine(code: string | null): string {
  return (code && LINES[code]) || FALLBACK;
}

// "The 5 people who already signed" and its smaller cases, for the W2b dialog.
export function signedAlready(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? "The person who already signed isn't asked again, and is still named in colleagues' recordings"
    : `The ${count} people who already signed aren't asked again, and are still named in colleagues' recordings`;
}

// The W2c sentence about the voice profiles that stay.
export function profilesStay(count: number): string {
  if (count <= 0) return 'There are no voice profiles yet.';
  if (count === 1)
    return "The 1 voice profile stays and keeps working in its owner's own recordings.";
  return `All ${count} voice profiles stay and keep working in their owners' own recordings.`;
}

// The W2c sentence about people who signed.
export function signedKeep(count: number): string {
  if (count <= 0) return 'Nobody has signed for this yet.';
  if (count === 1)
    return "The 1 person who signed keeps their choice, so they're named again if you turn it back on.";
  return `The ${count} people who signed keep their choice, so they're named again if you turn it back on.`;
}
