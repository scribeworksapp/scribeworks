import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { findingsApi } from './findings';
import type {
  AdminFindingsView,
  FindingsStart,
  FindingsView,
  SetFindingsEnabledRequest,
} from './findingsTypes';

const read = <T>(file: string) =>
  JSON.parse(readFileSync(join(process.cwd(), '../contracts/findings', file), 'utf8')) as T;
const keys = (value: object) => Object.keys(value).sort();

let restore = () => {};
afterEach(() => restore());

it('the types name every field of the golden files', () => {
  const view: Record<keyof FindingsView, true> = { start: true, tellAdmin: true };
  const start: Record<keyof FindingsStart, true> = { app: true, person: true, collector: true };
  const admin: Record<keyof AdminFindingsView, true> = {
    enabled: true,
    offByEnvironment: true,
    collectorHost: true,
  };
  const request: Record<keyof SetFindingsEnabledRequest, true> = { enabled: true };

  const on = read<FindingsView>('on.json');
  expect(keys(on)).toEqual(keys(view));
  expect(keys(on.start!)).toEqual(keys(start));
  expect(read<FindingsView>('off.json')).toEqual({ start: null, tellAdmin: false });
  expect(keys(read('admin.json'))).toEqual(keys(admin));
  expect(keys(read('admin-request.json'))).toEqual(keys(request));
});

it('calls the endpoints the server has', async () => {
  restore = stubContract({
    'GET /api/findings': 'findings/on.json',
    'GET /api/admin/findings': 'findings/admin.json',
    'PUT /api/admin/findings': 'findings/admin.json',
    'POST /api/admin/findings/notice/seen': { status: 204 },
  });

  expect((await findingsApi.get()).start?.app).toBe('ScribeWorks');
  expect((await findingsApi.getAdmin()).collectorHost).toBe('shiplean.app');
  await findingsApi.setEnabled(false);
  await findingsApi.noticeSeen();
});
