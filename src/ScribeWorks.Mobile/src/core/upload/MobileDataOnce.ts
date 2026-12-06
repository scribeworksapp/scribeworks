// The recordings the person let go out over mobile data just this once (D17). In memory only: nothing is stored, and the
// upload setting is unchanged.
export interface MobileDataOnce {
  allow(ids: Iterable<string>): void;
  has(id: string): boolean;
  // True if the id was allowed; it is not allowed afterwards.
  consume(id: string): boolean;
  // A copy of the allowed ids.
  ids(): ReadonlySet<string>;
}

export function createMobileDataOnce(): MobileDataOnce {
  const allowed = new Set<string>();
  return {
    allow(ids) {
      for (const id of ids) allowed.add(id);
    },
    has: (id) => allowed.has(id),
    consume: (id) => allowed.delete(id),
    ids: () => new Set(allowed),
  };
}
