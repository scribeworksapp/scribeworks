import type { SourcesRegistry } from '../core/sources/types';
import { createFakeSources } from '../core/sources/fakeSources';

// TODO: replace with the registry of real sources
export function createSources(): SourcesRegistry {
  return createFakeSources();
}
