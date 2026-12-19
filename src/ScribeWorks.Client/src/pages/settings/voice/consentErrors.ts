export const CONSENT_ERRORS: Record<string, string> = {
  consent_incomplete: 'Tick the box and type your full name to sign.',
  consent_outdated:
    'The consent text has just changed. Close this and open it again to read the new text.',
  voice_profiles_off: 'Voice profiles were turned off on this server.',
};

// Only the shared part of a signature can fail these ways.
export const SHARED_ERRORS: Record<string, string> = {
  consent_incomplete: 'Tick every box and type your full name to sign.',
  shared_matching_off: 'Your admin has turned shared matching off, so you can’t sign for it now.',
  no_profile: 'Your voice profile isn’t ready yet. Finish making it, then sign for this.',
};

export const FALLBACK_ERROR = "Couldn't send your consent. Check your connection and try again.";

export const consentError = (code: string, shared: boolean) =>
  (shared ? SHARED_ERRORS[code] : undefined) ?? CONSENT_ERRORS[code] ?? FALLBACK_ERROR;
