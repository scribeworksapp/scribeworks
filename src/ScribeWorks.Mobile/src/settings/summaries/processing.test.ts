import { describe, expect, it } from 'vitest';
import { processingSummaryText } from './processingText';

describe('processingSummaryText', () => {
  it('says audio on Wi-Fi by default', () => {
    expect(processingSummaryText({ uploadAudio: true, useMobileData: false })).toBe(
      'Right away · audio on Wi-Fi',
    );
  });

  it('says audio on mobile data when that is allowed', () => {
    expect(processingSummaryText({ uploadAudio: true, useMobileData: true })).toBe(
      'Right away · audio on mobile data',
    );
  });

  it('says text only when audio stays on the phone, whatever the data setting', () => {
    expect(processingSummaryText({ uploadAudio: false, useMobileData: false })).toBe(
      'Right away · text only',
    );
    expect(processingSummaryText({ uploadAudio: false, useMobileData: true })).toBe(
      'Right away · text only',
    );
  });
});
