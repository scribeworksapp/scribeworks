export class PlaudProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

// The device speaks a protocol this build cannot (protocol 30 needs an ECC session).
export class UnsupportedProtocolError extends PlaudProtocolError {
  constructor(readonly protocolVersion: number) {
    super(`Plaud protocol ${protocolVersion} is not supported`);
  }
}

// The device did not give a usable session key: wrong keys, or it refused the signature.
export class PlaudUnlockError extends PlaudProtocolError {}

export class PlaudHandshakeError extends PlaudProtocolError {
  constructor(readonly status: number) {
    super(`The device refused the handshake (status ${status})`);
  }
}

export class PlaudTimeoutError extends PlaudProtocolError {}

// An encrypted packet from the device failed its authentication tag.
export class PlaudAuthTagError extends PlaudProtocolError {
  constructor() {
    super('A packet from the device failed authentication');
  }
}

export class PlaudCancelledError extends PlaudProtocolError {
  constructor() {
    super('The transfer was cancelled');
  }
}

export class PlaudRefusedError extends PlaudProtocolError {}
