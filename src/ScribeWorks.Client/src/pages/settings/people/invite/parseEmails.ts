// Splits pasted text into addresses: one per line, or separated by commas, semicolons or spaces.
// Whether an address is valid is the server's call (it comes back in `skipped`).
export function splitEmails(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

// Adds new addresses after the existing ones, ignoring repeats (case-insensitive).
export function addEmails(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing.map((e) => e.toLowerCase()));
  const result = [...existing];
  for (const email of incoming) {
    if (!seen.has(email.toLowerCase())) {
      seen.add(email.toLowerCase());
      result.push(email);
    }
  }
  return result;
}
