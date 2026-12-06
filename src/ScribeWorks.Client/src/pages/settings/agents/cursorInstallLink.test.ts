import { describe, expect, it } from 'vitest';
import { cursorInstallLink } from './cursorInstallLink';

const decode = (link: string) => {
  const config = new URL(link).searchParams.get('config') ?? '';
  return JSON.parse(
    new TextDecoder().decode(Uint8Array.from(atob(config), (c) => c.charCodeAt(0))),
  );
};

describe('cursorInstallLink', () => {
  it('carries the address as base64 JSON', () => {
    expect(decode(cursorInstallLink('https://scribe.example.com/mcp'))).toEqual({
      url: 'https://scribe.example.com/mcp',
    });
  });

  it('does not throw on a non-ASCII address and round-trips it', () => {
    const url = 'https://scribe.example.com/mcp/café-日本';
    expect(decode(cursorInstallLink(url))).toEqual({ url });
  });
});
