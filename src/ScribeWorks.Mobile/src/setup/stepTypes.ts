// What a step body gets from the flow that draws it (K4).
export type StepBodyProps = {
  mode: 'first' | 'again' | 'single';
  progress?: { index: number; count: number };
  // Records the step done and moves on.
  next(): void;
  // Records the step skipped and moves on.
  skip(): void;
  // Hands over to the flow: P9 in first mode, a plain exit otherwise.
  close?(): void;
};
