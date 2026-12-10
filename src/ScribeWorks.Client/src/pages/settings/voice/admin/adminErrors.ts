import { ApiError } from '../../../../api/client';

export const KEYS_MISSING = 'voice_keys_missing';

const LINES: Record<string, string> = {
  policy_url_required: 'Add the link to your published retention policy.',
  checklist_required: 'Tick all three before you turn voice profiles on.',
  confirm_required: 'Type DELETE to confirm.',
  invalid_request: 'Check the link and the months (1–24).',
};

const FALLBACK = "Couldn't save. Try again.";

// The code the server answered with (the ApiError message), or null when the failure wasn't an answer.
export function errorCode(error: unknown): string | null {
  return error instanceof ApiError ? error.message : null;
}

// The line next to the field for a failed save.
export function errorLine(error: unknown): string {
  const code = errorCode(error);
  return (code && LINES[code]) || FALLBACK;
}

// The number a profilesLabel starts with ("4 people have a voice profile"), or null when it has none.
export function profileCount(label: string): number | null {
  const match = /^\d+/.exec(label.trim());
  return match ? Number(match[0]) : null;
}
