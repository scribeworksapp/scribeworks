type Props = {
  includeText: boolean;
  onChange: (includeText: boolean) => void;
};

const CHOICES = [
  {
    includeText: false,
    title: 'IDs and a link to fetch the text',
    help: "The link works for 24 hours. The text stays off the receiver's logs.",
  },
  {
    includeText: true,
    title: 'Include the text',
    help: 'Transcript, clean-up and summary text go in the body. Simpler for Zapier and n8n, but the text is then stored wherever the receiver logs requests.',
  },
];

// The two radios for what a payload carries.
export function PayloadChoice({ includeText, onChange }: Props) {
  return (
    <fieldset className="grid gap-2">
      <legend className="font-bold text-ink">What the payload carries</legend>
      {CHOICES.map((choice) => (
        <label
          key={choice.title}
          className={`flex cursor-pointer items-start gap-3 rounded-panel border px-3 py-2.5 ${includeText === choice.includeText ? 'border-ink' : 'border-edge'}`}
        >
          <input
            type="radio"
            name="payload"
            className="mt-1"
            checked={includeText === choice.includeText}
            onChange={() => onChange(choice.includeText)}
          />
          <span className="grid gap-0.5">
            <b className="text-ink">{choice.title}</b>
            <small className="text-meta text-ink-muted">{choice.help}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
