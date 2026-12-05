// "200 · 5 Dec 2026, 10:41:07 UTC": the server's label, with the status code in mono and coloured. The words stay.
export function LastDelivery({ label }: { label: string }) {
  const match = /^(\d{3}|[a-z][a-z ]*) · (.*)$/.exec(label);
  if (match === null) return <>{label}</>;
  const [, code, when] = match;
  const good = code.startsWith('2');
  return (
    <>
      <span className={`font-mono font-bold ${good ? 'text-ok' : 'text-danger'}`}>{code}</span>
      {' · '}
      {when}
    </>
  );
}
