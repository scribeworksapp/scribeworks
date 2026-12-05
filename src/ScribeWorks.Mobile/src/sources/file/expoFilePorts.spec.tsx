import { File } from 'expo-file-system';
import { createExpoFilePorts } from './expoFilePorts';

const settled = () => (File as unknown as { settled: string[] }).settled;

describe('createExpoFilePorts copyIntoStorage', () => {
  beforeEach(() => {
    settled().length = 0;
  });

  it('waits for the async copy to finish before reading the copy', async () => {
    const result = await createExpoFilePorts().copyIntoStorage({
      uri: 'content://picked/clip',
      name: 'clip.mp4',
      mimeType: 'video/mp4',
    });

    // The fake copy settles on a later tick and sets the size then: an un-awaited copy reads 0.
    expect(settled()).toEqual([`copy content://picked/clip -> ${result.uri}`]);
    expect(result.size).toBe(1234);
  });
});
