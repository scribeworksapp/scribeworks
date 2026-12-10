import { WarnIcon } from '../../../../components/icons';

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
      className="grid grid-cols-[auto_1fr] items-start gap-x-2 gap-y-1 rounded-xl bg-danger-soft p-3 text-danger"
    >
      <WarnIcon className="mt-0.5 size-4" />
      <p className="font-bold">Part {step} wasn't kept</p>
      <p className="col-start-2 text-meta">{reasonLabel}</p>
      <div className="col-start-2 mt-1">
        <button type="button" className="btn-signal" onClick={onReadAgain}>
          Read part {step} again
        </button>
      </div>
    </div>
  );
}
