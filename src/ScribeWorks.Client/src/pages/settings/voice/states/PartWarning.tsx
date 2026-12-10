export type PartWarningProps = {
  step: number;
  // V2's reasonLabel for the rejected part.
  reasonLabel: string;
  onReadAgain: () => void;
};

// S1: a part the server didn't keep, with its one reason and the way to read it again.
export function PartWarning({ step, reasonLabel, onReadAgain }: PartWarningProps) {
  return (
    <div
      data-testid="part-warning"
      role="alert"
      className="grid gap-2 rounded-panel border border-danger p-4"
    >
      <p className="font-bold text-danger">Part {step} wasn't kept</p>
      <p className="text-ink">{reasonLabel}</p>
      <div>
        <button type="button" className="btn-signal" onClick={onReadAgain}>
          Read part {step} again
        </button>
      </div>
    </div>
  );
}
