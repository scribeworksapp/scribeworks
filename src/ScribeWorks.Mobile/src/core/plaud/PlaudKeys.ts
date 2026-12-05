export interface PlaudKeys {
  serial: string;
  snSignature: string;
  accountPrivateKeyPem: string;
  // The account's user id right-padded with '0' to 32 characters: the protocol-20 handshake token.
  bindToken: string;
}
