import { describe, expect, it } from 'vitest';
import { acceptImport, IMPORT_REJECTED_MESSAGE } from './acceptImport';

describe('acceptImport', () => {
  it.each([
    ['memo.m4a', 'audio/mp4', 'audio/mp4'],
    ['memo.m4a', 'audio/x-m4a', 'audio/mp4'],
    ['clip.mp4', 'video/mp4', 'audio/mp4'],
    ['song.mp3', 'audio/mpeg', 'audio/mpeg'],
    ['rec.wav', 'audio/x-wav', 'audio/wav'],
    ['voice.ogg', 'audio/ogg', 'audio/ogg'],
    ['voice.opus', 'audio/opus', 'audio/ogg'],
    ['voice', 'application/ogg', 'audio/ogg'],
    ['track.aac', 'audio/aac', 'audio/aac'],
    ['track.flac', 'audio/flac', 'audio/flac'],
  ])('accepts %s with MIME %s by its MIME type', (name, mime, expected) => {
    expect(acceptImport(name, mime)).toEqual({ accepted: true, mimeType: expected });
  });

  it.each([
    ['voice.opus', 'application/octet-stream', 'audio/ogg'],
    ['VOICE.OPUS', '', 'audio/ogg'],
    ['memo.m4a', null, 'audio/mp4'],
    ['memo.m4a', 'video/quicktime', 'audio/mp4'],
    ['a.b.mp3', undefined, 'audio/mpeg'],
    ['rec.wav', 'application/octet-stream', 'audio/wav'],
    ['x.oga', '', 'audio/ogg'],
    ['x.aac', '', 'audio/aac'],
    ['x.flac', '', 'audio/flac'],
    ['x.mp4', '', 'audio/mp4'],
  ])('accepts %s with MIME %s by its extension', (name, mime, expected) => {
    expect(acceptImport(name, mime)).toEqual({ accepted: true, mimeType: expected });
  });

  it.each([
    ['photo.jpg', 'image/jpeg'],
    ['notes.pdf', 'application/pdf'],
    ['data.bin', 'application/octet-stream'],
    ['voice.amr', 'application/octet-stream'],
    ['noextension', ''],
    ['song.mp3.txt', 'text/plain'],
    ['voice.amr', 'audio/amr'],
  ])('rejects %s with MIME %s', (name, mime) => {
    expect(acceptImport(name, mime)).toEqual({ accepted: false });
  });

  it('names the kinds that work', () => {
    expect(IMPORT_REJECTED_MESSAGE).toMatch(
      /^ScribeWorks can't read that file\. Pick an audio file: m4a, mp3/,
    );
  });
});
