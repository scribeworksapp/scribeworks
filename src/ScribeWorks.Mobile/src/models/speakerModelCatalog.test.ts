import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { speakerModelCatalog } from './speakerModelCatalog';

// src/tools/speaker-models.sha256 is the server's pin; the phone must fetch the same files.
const pin = readFileSync(join(__dirname, '../../../tools/speaker-models.sha256'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => {
    const [sha256, name] = line.trim().split(/\s+/);
    return { sha256, name };
  });

describe('speaker model catalog', () => {
  it('names and sha256s match the server pin', () => {
    const [model] = speakerModelCatalog;
    expect(speakerModelCatalog).toHaveLength(1);
    expect(model.info.id).toBe('speakers-pyannote3-campp');
    expect(model.files.map((f) => ({ sha256: f.sha256, name: f.name }))).toEqual(pin);
    expect(model.files.map((f) => f.role)).toEqual(['segmentation', 'embedding']);
  });

  it('pins each file to a commit and its size', () => {
    const [model] = speakerModelCatalog;
    expect(model.files.map((f) => f.bytes)).toEqual([5992913, 28281165]);
    for (const file of model.files) expect(file.url).toMatch(/\/resolve\/[0-9a-f]{40}\//);
  });
});
