export class PlaudBadLoginError extends Error {
  constructor() {
    super('The recorder account rejected the email or password');
    this.name = 'PlaudBadLoginError';
  }
}

export class PlaudSerialNotOnAccountError extends Error {
  constructor(readonly serial: string) {
    super(`Device ${serial} is not on this recorder account`);
    this.name = 'PlaudSerialNotOnAccountError';
  }
}

export class PlaudNetworkError extends Error {
  constructor(detail: string) {
    super(`Could not reach the recorder account service: ${detail}`);
    this.name = 'PlaudNetworkError';
  }
}
