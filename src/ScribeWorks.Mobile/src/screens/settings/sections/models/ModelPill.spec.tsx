import { statePill } from './ModelPill';

describe('statePill', () => {
  it('says Downloading with no percentage, so neither the pill nor a sheet row changes while it counts', () => {
    for (const progress of [0, 0.05, 0.1, 0.99, 1]) {
      expect(statePill({ status: 'downloading', progress })).toEqual({
        text: 'Downloading',
        tone: 'info',
      });
    }
  });

  it('words the other states', () => {
    expect(statePill({ status: 'ready', progress: 1 }).text).toBe('Ready');
    expect(statePill({ status: 'failed', progress: 0 }).text).toBe('Download failed');
    expect(statePill({ status: 'missing', progress: 0 }).text).toBe('Not downloaded');
  });
});
