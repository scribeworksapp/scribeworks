import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findings } from '@shiplean/findings';
import { counted, startFindings, stopFindings, track } from './track';

const start = { app: 'ScribeWorks', person: 'p1', collector: 'http://127.0.0.1:9/v1/findings' };

describe('track', () => {
  beforeEach(() => {
    vi.spyOn(findings, 'start').mockImplementation(() => {});
    vi.spyOn(findings, 'track').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    startFindings(start);
  });

  it('hands the name and only the tags that are set to the library', () => {
    startFindings(start);

    track('recording.downloaded', { what: 'audio', format: undefined });
    track('recordings.searched');

    expect(findings.start).toHaveBeenCalledWith(start);
    expect(vi.mocked(findings.track).mock.calls).toEqual([
      ['recording.downloaded', undefined, { what: 'audio' }],
      ['recordings.searched', undefined, undefined],
    ]);
  });

  it('counts nothing once stopped, until it is started again', () => {
    stopFindings();
    track('recordings.searched');
    expect(findings.track).not.toHaveBeenCalled();

    startFindings(start);
    track('recordings.searched');
    expect(findings.track).toHaveBeenCalledTimes(1);
  });

  it('counts a call that succeeds and hands on its answer', async () => {
    startFindings(start);

    await expect(counted('summary.requested', Promise.resolve('card'))).resolves.toBe('card');

    expect(findings.track).toHaveBeenCalledWith('summary.requested', undefined, undefined);
  });

  it('does not count a call that fails, and passes on the error', async () => {
    startFindings(start);

    await expect(counted('summary.requested', Promise.reject(new Error('no')))).rejects.toThrow(
      'no',
    );

    expect(findings.track).not.toHaveBeenCalled();
  });
});
