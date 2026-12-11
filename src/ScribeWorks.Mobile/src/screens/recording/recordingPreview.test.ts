import { describe, expect, it } from 'vitest';
import { readRecordingPreview, recordingHref, type RecordingPreview } from './recordingPreview';

const preview: RecordingPreview = {
  id: 'r1',
  title: 'Standup',
  when: 'Today 10:02',
  duration: '12:30',
  sourceKind: 'mic',
  sourceName: 'Phone microphone',
  stage: 'transcribing',
  progress: '0.4',
};

describe('recordingPreview', () => {
  it('recordingPreview: round-trips through route params', () => {
    const href = recordingHref(preview);
    expect(href.pathname).toBe('/recording/[id]');
    expect(readRecordingPreview(href.params)).toEqual(preview);
    const noProgress: RecordingPreview = { ...preview, progress: undefined };
    delete noProgress.progress;
    expect(readRecordingPreview(recordingHref(noProgress).params)).toEqual(noProgress);
  });

  it('recordingPreview: returns null when a field is missing', () => {
    expect(readRecordingPreview({ id: 'r1' })).toBeNull();
    expect(readRecordingPreview({ ...preview, title: undefined })).toBeNull();
  });

  it('recordingPreview: returns null when a field is not a string or not a known value', () => {
    expect(readRecordingPreview({ ...preview, duration: ['1:00'] })).toBeNull();
    expect(readRecordingPreview({ ...preview, stage: 'nonsense' })).toBeNull();
    expect(readRecordingPreview({ ...preview, sourceKind: 'radio' })).toBeNull();
  });
});
