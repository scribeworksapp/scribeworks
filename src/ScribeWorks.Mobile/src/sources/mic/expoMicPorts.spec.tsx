import type { AudioRecorder } from 'expo-audio';
import { setAudioModeAsync } from 'expo-audio';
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
