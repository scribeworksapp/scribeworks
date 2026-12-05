import { cbc } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

// Plaud answers with `x-encrypt-response: 1` as a Fernet token. The key is baked into Plaud's own app (documented in
// roopen219/plaude-archiver): 32 bytes, HMAC key [0:16], AES key [16:32].
const FERNET_KEY = base64urlDecode('8rRmMCskL3NaUiGr-UsmEEeI8NKH-ZfeGbpRGqSLpuI=');

export function base64urlDecode(text: string): Uint8Array {
  let t = text.trim().replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4 !== 0) t += '=';
  const raw = atob(t);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function fernetDecrypt(token: string): string {
  const raw = base64urlDecode(token);
  if (raw.length < 73 || raw[0] !== 0x80) throw new Error('Fernet: bad version or length');
  const body = raw.subarray(0, raw.length - 32);
  const mac = raw.subarray(raw.length - 32);
  const expected = hmac(sha256, FERNET_KEY.subarray(0, 16), body);
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= expected[i] ^ mac[i];
  if (diff !== 0) throw new Error('Fernet: HMAC check failed');
  const iv = raw.subarray(9, 25);
  const ciphertext = raw.subarray(25, raw.length - 32);
  return new TextDecoder().decode(cbc(FERNET_KEY.subarray(16), iv).decrypt(ciphertext));
}
