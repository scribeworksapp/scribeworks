import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import { accountOpenValues } from './openValues.account';
import { recordingsOpenValues } from './openValues.recordings';
import { transcriptionOpenValues } from './openValues.transcription';
import { voiceOpenValues } from './openValues.voice';
import {
  tableProblems,
  valueAt,
  withValueAt,
  type OpenValueRow,
  type OpenValuesFile,
} from './openValuesTable';

const file = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../contracts/app-open-values.json'), 'utf8'),
) as OpenValuesFile;

const tables: Record<string, OpenValueRow[]> = {
  voice: voiceOpenValues,
  recordings: recordingsOpenValues,
  account: accountOpenValues,
  transcription: transcriptionOpenValues,
};

describe('open values', () => {
  it('every open value is read as unknown by its client', async () => {
    for (const row of Object.values(tables).flat()) {
      const reply = withValueAt(golden(row.golden), row.path, 'a_new_value');
      const read = await row.read(reply);
      expect(valueAt(read, row.path), row.field).toBe('unknown');
    }
  });

  it('every row reads its own golden value as itself', async () => {
    for (const row of Object.values(tables).flat()) {
      const reply = golden(row.golden);
      const read = await row.read(reply);
      expect(valueAt(read, row.path), row.field).toBe(valueAt(reply, row.path));
    }
  });

  it('the file and the tables match, area by area', () => {
    expect(Object.keys(file.open).sort()).toEqual(Object.keys(tables).sort());
    for (const [area, rows] of Object.entries(tables)) {
      expect(tableProblems(file.open[area], rows), area).toEqual([]);
    }
  });

  it('a listed field without a row fails', () => {
    expect(tableProblems(['A.b', ...file.open.voice], voiceOpenValues)).toEqual([
      'A.b is listed and has no row',
    ]);
    expect(tableProblems([], voiceOpenValues)).toHaveLength(voiceOpenValues.length);
  });
});
