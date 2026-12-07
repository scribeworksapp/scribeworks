// New copy where the mock-up has none: the server's error codes in plain words.
export const OPENROUTER_URL = 'https://openrouter.ai/api/v1';

export function errorText(code: string, address = ''): string {
  switch (code) {
    case 'invalid_url':
      return 'That is not a web address. Start it with http:// or https://.';
    case 'key_refused':
      return 'OpenRouter refused this key. Check that it is copied in full and has not been revoked.';
    case 'no_models_ticked':
      return 'Tick at least one model first.';
    case 'no_model_list':
      return `No model list at ${address}`;
    case 'unreachable':
      return `ScribeWorks could not reach ${address}. Check the address and that the server is running.`;
    case 'locked_by_environment':
      return 'This provider is set by the server environment, so it cannot be changed here.';
    default:
      return 'Could not save the provider. Try again.';
  }
}

export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : '');
