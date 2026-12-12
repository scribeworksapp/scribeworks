import { describe, expect, it, vi } from 'vitest';
import { aboutSummaryText, appVersion, versionWithBuild } from './about';

vi.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '0.0.31' }, nativeBuildVersion: '12' },
}));

describe('about summary', () => {
  it('says the version and that setup can run again', () => {
    expect(aboutSummaryText('0.0.31')).toBe('Version 0.0.31 · run setup again');
  });
  it('reads the version and build from the app config', () => {
    expect(appVersion()).toEqual({ version: '0.0.31', build: '12' });
    expect(versionWithBuild()).toBe('0.0.31 (12)');
  });
});
