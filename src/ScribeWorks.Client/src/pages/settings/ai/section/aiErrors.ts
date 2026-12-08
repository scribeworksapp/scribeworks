// Every 400 and 409 code the Settings > AI API returns, in words. The client puts the server's code in ApiError.message.
const WORDS: Record<string, string> = {
  fallback_leaves_network:
    'A local model can only fall back to another local model. Pick one that runs on your network, or leave the fallback empty.',
  unknown_model: 'That model is no longer available. Pick another one.',
  default_required: 'The Default task needs a model. Pick one for Default first.',
  provider_in_use:
    'This provider is still used by a task or as a fallback. Change those tasks first, then remove it.',
  locked_by_environment: 'This provider comes from the server settings and cannot be changed here.',
  invalid_url: 'That address does not look right. Use a full address such as http://server:11434.',
  key_refused: 'The provider refused the key. Check it and try again.',
  no_models_ticked: 'Tick at least one model.',
  no_model_list: 'No model list was found at that address.',
  unreachable: 'Nothing answered at that address.',
};

export function aiErrorText(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  return WORDS[code] ?? (code || 'That did not work. Try again.');
}
