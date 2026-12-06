// Cursor's install link carries the server's config as base64 of {"url": ...}. The JSON is encoded to UTF-8 bytes
// first, because btoa throws on any character above Latin-1 (an address with a non-ASCII host or path).
export function cursorInstallLink(url: string): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ url }));
  const config = btoa(String.fromCharCode(...bytes));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=scribeworks&config=${config}`;
}
