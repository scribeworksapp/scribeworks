// The events of a webhook as the mock-ups show them: the first event in a chip, then "+N" for the rest. The server's
// label is "<first event> +N" or just "<first event>".
export function EventChips({ label }: { label: string }) {
  const [first, more] = label.split(' +');
  return (
    <span className="whitespace-nowrap">
      <code className="rounded-md border border-edge-strong bg-ground px-1.5 py-0.5 font-mono text-[0.8125rem] text-ink">
        {first}
      </code>
      {more !== undefined && <span className="ml-1 text-ink-muted"> +{more}</span>}
    </span>
  );
}
