import { describe, expect, it } from 'vitest';
import { exportUrl } from './adminCorrections';

describe('admin corrections export api', () => {
  it('exportUrl puts the period in the query', () => {
    expect(exportUrl(30)).toBe('/api/admin/corrections/export?days=30');
  });
});
