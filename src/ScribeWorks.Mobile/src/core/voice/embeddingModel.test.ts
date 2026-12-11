import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMBEDDING_MODEL_SHA } from './embeddingModel';

describe('embeddingModel', () => {
  it('EMBEDDING_MODEL_SHA equals the embedding.onnx line of speaker-models.sha256', () => {
    const line = readFileSync(join(__dirname, '../../../../tools/speaker-models.sha256'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      .find(([, name]) => name === 'embedding.onnx');
    expect(EMBEDDING_MODEL_SHA).toBe(line?.[0]);
  });
});
