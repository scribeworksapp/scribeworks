// C-E6: the headers for the next signed-in HTTP call, with a synchronous cache for streaming uploads.
export interface AuthHeaderSource {
  headers(): Promise<Record<string, string>>;
  cachedHeaders(): Record<string, string>;
}
