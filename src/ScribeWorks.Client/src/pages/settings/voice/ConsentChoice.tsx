export type ConsentChoiceValue = 'own' | 'everyone';

const OPTIONS: { value: ConsentChoiceValue; label: string }[] = [
  { value: 'own', label: 'My recordings only' },
  { value: 'everyone', label: "Everyone's recordings on this server" },
];

// W5: where ScribeWorks names the person. Two radio cards.
export function ConsentChoice({
  value,
  onChange,
}: {
  value: ConsentChoiceValue;
  onChange: (value: ConsentChoiceValue) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-base font-bold text-ink">
        Where should ScribeWorks name you?
      </legend>
      {OPTIONS.map((option) => (
        <label
          key={option.value}
          className={`flex cursor-pointer items-center gap-3 rounded-panel border px-4 py-3.5 text-base font-bold text-ink ${
            option.value === value ? 'border-ink bg-ground' : 'border-edge-strong bg-panel'
          }`}
        >
          <input
            type="radio"
            name="consent-choice"
            className="size-4 accent-ink"
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
