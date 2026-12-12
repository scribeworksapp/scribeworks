import { describe, expect, it } from 'vitest';
import { readSharedPreview, sharedRecordingHref, type SharedPreview } from './sharedPreview';

const preview: SharedPreview = {
  id: 's1',
  title: 'Design review',
  ownerName: 'Ana Silva',
  recordedLabel: 'Tue 12:44',
  lengthLabel: '41 min',
};

describe('sharedPreview', () => {
  it('sharedPreview: round-trips through route params', () => {
    const href = sharedRecordingHref(preview);
    expect(href.pathname).toBe('/shared-recording/[id]');
    expect(readSharedPreview(href.params)).toEqual(preview);
  });

  it('sharedPreview: returns null when a field is missing or not a string', () => {
    expect(readSharedPreview({ id: 's1' })).toBeNull();
    expect(readSharedPreview({ ...preview, ownerName: ['a', 'b'] })).toBeNull();
  });
});
