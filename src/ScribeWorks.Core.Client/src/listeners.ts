// A set of listeners: add returns the function that removes one, and emit calls each with the value.
export function listeners<T>() {
  const set = new Set<(value: T) => void>();
  return {
    add(listener: (value: T) => void): () => void {
      set.add(listener);
      return () => void set.delete(listener);
    },
    emit(value: T): void {
      for (const listener of [...set]) listener(value);
    },
  };
}
