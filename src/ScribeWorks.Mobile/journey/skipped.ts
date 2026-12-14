// Thrown by a step whose input is missing (an earlier step failed to leave it). The report says "skipped: <what>".
export class MissingInput extends Error {
  constructor(what: string) {
    super(`skipped: ${what}`);
    this.name = 'MissingInput';
  }
}
