import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import type { ServerRecordingPage } from '../upload/RecordingsApi';
import { readRecordingPage } from './readRecordingPage';

describe('readRecordingPage', () => {
  it("a page from a server older than server transcription reads as 'none'", () => {
    const page = golden('recordings/recording-page.json') as ServerRecordingPage;
    const { transcription, ...older } = page;
    expect(transcription.state).toBe('none');
    expect(readRecordingPage(older).transcription).toEqual(transcription);
  });
});
