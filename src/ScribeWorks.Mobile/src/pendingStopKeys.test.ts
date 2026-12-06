import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');

describe('PendingStops.swift', () => {
  it('has a PendingStop property for every key of the golden pending-stops.json', () => {
    const golden = JSON.parse(
      readFileSync(join(root, 'modules/lock-card/fixtures/pending-stops.json'), 'utf8'),
    ) as Record<string, unknown>[];
    const swift = readFileSync(join(root, 'modules/lock-card/ios/PendingStops.swift'), 'utf8');
    const struct = swift.slice(
      swift.indexOf('struct PendingStop'),
      swift.indexOf('final class PendingStops'),
    );
    const properties = [...struct.matchAll(/^ {2}var (\w+):/gm)].map((m) => m[1]);
    const keys = new Set(golden.flatMap((stop) => Object.keys(stop)));

    expect(keys.size).toBeGreaterThan(0);
    for (const key of keys) {
      expect(properties, key).toContain(key);
      expect(struct, key).toMatch(new RegExp(`"${key}":\\s*${key}\\b`));
    }
  });

  it('reads a stop with no startedFrom key as app (C2)', () => {
    const swift = readFileSync(join(root, 'modules/lock-card/ios/PendingStops.swift'), 'utf8');
    expect(swift).toMatch(
      /decodeIfPresent\(StartedFrom\.self, forKey: \.startedFrom\) \?\? \.app\s*$/m,
    );
  });
});
