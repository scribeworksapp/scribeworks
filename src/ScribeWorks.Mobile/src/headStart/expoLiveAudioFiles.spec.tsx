import { expoLiveAudioFiles } from './expoLiveAudioFiles';

const mockHandle: {
  offset: number;
  closed: number;
  script: number[][];
  readBytes: jest.Mock<Promise<Uint8Array>, [number]>;
  close(): void;
} = {
  offset: 0,
  closed: 0,
  script: [],
  readBytes: jest.fn(async (length: number) => {
    const next = mockHandle.script.shift() ?? [];
    return Uint8Array.from(next.slice(0, length));
  }),
  close: () => void mockHandle.closed++,
};
const mockOpen = jest.fn<typeof mockHandle, unknown[]>(() => mockHandle);
const mockUris: string[] = [];

jest.mock('expo-file-system', () => ({
  FileMode: { ReadOnly: 'r', ReadWrite: 'rw' },
  File: class {
    constructor(uri: string) {
      mockUris.push(uri);
    }
    open(...mode: unknown[]) {
      return mockOpen(...mode);
    }
  },
}));

describe('expo live audio files', () => {
  beforeEach(() => {
    Object.assign(mockHandle, { offset: 0, closed: 0, script: [] });
    mockOpen.mockClear();
  });

  it('opens the copy read only, at the offset asked, and fills a short read', async () => {
    mockHandle.script = [[1, 2], [3], [4, 5]];
    const handle = await expoLiveAudioFiles.open('file:///live/a.wav');
    expect(mockUris).toEqual(['file:///live/a.wav']);
    expect(mockOpen).toHaveBeenCalledWith('r');
    const bytes = await handle.read(100, 5);
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4, 5]);
    expect(mockHandle.readBytes).toHaveBeenCalledTimes(3);
    expect(mockHandle.offset).toBe(100);
  });

  it('gives what the file has when it ends first, and closes the handle', async () => {
    mockHandle.script = [[1, 2]];
    const handle = await expoLiveAudioFiles.open('file:///live/a.wav');
    expect(Array.from(await handle.read(0, 5))).toEqual([1, 2]);
    handle.close();
    expect(mockHandle.closed).toBe(1);
  });
});
