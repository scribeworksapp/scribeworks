import { describe, expect, it } from 'vitest';
import { adminCorrectionsApi } from './adminCorrections';

describe('admin corrections export api', () => {
  it('exportUrl puts the period in the query', () => {
    expect(adminCorrectionsApi.exportUrl(30)).toBe('/api/admin/corrections/export?days=30');
  });
});
