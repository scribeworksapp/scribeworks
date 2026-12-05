import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { concat, readU32, u32le } from './bytes';

export interface SessionSecret {
  key: Uint8Array;
  nonce: Uint8Array;
  aad: Uint8Array;
}

// Protocol-20 link: ChaCha20-Poly1305 over (seq u32 || packet), with a nonce and AAD fixed for the
// session. On the wire a packet is ciphertext || tag. The app's first sent seq is 2; received
// packets whose seq is not higher than the last one are dropped.
export class PlaudCipher {
  private txSeq: number;
  private rxSeq = -1;

  constructor(
    private readonly secret: SessionSecret,
    firstTxSeq = 2,
  ) {
    this.txSeq = firstTxSeq - 1;
  }

  seal(packet: Uint8Array): Uint8Array {
    this.txSeq += 1;
    const aead = chacha20poly1305(this.secret.key, this.secret.nonce, this.secret.aad);
    return aead.encrypt(concat(u32le(this.txSeq), packet));
  }

  // The inner packet; null for a replay; throws when the tag does not verify.
  open(wire: Uint8Array): Uint8Array | null {
    const aead = chacha20poly1305(this.secret.key, this.secret.nonce, this.secret.aad);
    const plain = aead.decrypt(wire);
    if (plain.length < 4) throw new RangeError('packet too short');
    const seq = readU32(plain, 0);
    if (seq <= this.rxSeq) return null;
    this.rxSeq = seq;
    return plain.subarray(4);
  }
}

// Splits the RSA-decrypted session secret: key[32], nonce[12], AAD[12], then a ChaCha20-Poly1305
// ciphertext that must decrypt to "PLAUD.AI". Returns null when it is too short or the check fails.
export function parseSessionSecret(plain: Uint8Array): SessionSecret | null {
  if (plain.length < 56) return null;
  const secret = {
    key: plain.slice(0, 32),
    nonce: plain.slice(32, 44),
    aad: plain.slice(44, 56),
  };
  const tail = plain.subarray(56);
  if (tail.length >= 16) {
    try {
      const check = chacha20poly1305(secret.key, secret.nonce, secret.aad).decrypt(tail);
      if (new TextDecoder().decode(check) !== SESSION_CHECK) return null;
    } catch {
      return null;
    }
  }
  return secret;
}

export const SESSION_CHECK = 'PLAUD.AI';
