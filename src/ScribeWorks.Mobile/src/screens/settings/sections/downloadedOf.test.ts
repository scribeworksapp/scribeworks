import { describe, expect, it } from 'vitest';
import { downloadedOf, downloadedOfWidest } from './downloadedOf';

describe('downloadedOf', () => {
  it('shows the done part in the label unit', () => {
    expect(downloadedOf('375 MB', 0.06)).toBe('22 of 375 MB');
    expect(downloadedOf('375 MB', 0)).toBe('0 of 375 MB');
    expect(downloadedOf('34 MB', 0.55)).toBe('18 of 34 MB');
  });

  it('keeps the label decimals', () => {
    expect(downloadedOf('1.4 GB', 0.5)).toBe('0.7 of 1.4 GB');
    expect(downloadedOf('1.4 GB', 0.99)).toBe('1.3 of 1.4 GB');
    expect(downloadedOf('9 KB', 0.5)).toBe('4 of 9 KB');
  });

  it('never passes the total', () => {
    expect(downloadedOf('375 MB', 1)).toBe('375 of 375 MB');
    expect(downloadedOf('375 MB', 1.2)).toBe('375 of 375 MB');
    expect(downloadedOf('375 MB', 0.9999)).toBe('374 of 375 MB');
    expect(downloadedOf('375 MB', -1)).toBe('0 of 375 MB');
    expect(downloadedOf('375 MB', Number.NaN)).toBe('0 of 375 MB');
  });

  it('shows a label it cannot read alone', () => {
    expect(downloadedOf('about 400 MB', 0.5)).toBe('about 400 MB');
    expect(downloadedOf('', 0.5)).toBe('');
    expect(downloadedOf('375', 0.5)).toBe('375');
  });

  it('has a widest that is the full line', () => {
    expect(downloadedOfWidest('375 MB')).toBe('375 of 375 MB');
    expect(downloadedOfWidest('big')).toBe('big');
  });
});
