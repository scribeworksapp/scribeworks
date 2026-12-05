import type { AudioRecorder } from 'expo-audio';
import { setAudioModeAsync } from 'expo-audio';
import { File } from 'expo-file-system';
import { createExpoMicPorts } from './expoMicPorts';

describe('createExpoMicPorts startRecording', () => {
  it('sets the audio mode with background recording before preparing and recording', async () => {
    const calls: string[] = [];
    jest.mocked(setAudioModeAsync).mockImplementationOnce(async () => {
      calls.push('setAudioModeAsync');
    });
    const recorder = {
      prepareToRecordAsync: jest.fn(async () => {
        calls.push('prepare');
      }),
      record: jest.fn(() => {
        calls.push('record');
      }),
    } as unknown as AudioRecorder;

    await createExpoMicPorts(recorder).startRecording();

    expect(setAudioModeAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsRecording: true, allowsBackgroundRecording: true }),
    );
    // The foreground service binds in prepare only if the mode is already set.
    expect(calls).toEqual(['setAudioModeAsync', 'prepare', 'record']);
  });
});

describe('createExpoMicPorts storeFile', () => {
  it('waits for the async move to finish before returning the stored uri', async () => {
    const settled = (File as unknown as { settled: string[] }).settled;
    settled.length = 0;
    const recorder = {} as unknown as AudioRecorder;

    const uri = await createExpoMicPorts(recorder).storeFile('file:///cache/rec.m4a', 'rec-1');

    // The fake move settles on a later tick: an un-awaited move has not happened when storeFile returns.
    expect(settled).toEqual([`move file:///cache/rec.m4a -> ${uri}`]);
  });
});
