export function EmptyRecordings() {
  return (
    <section className="panel mx-auto mt-16 max-w-2xl p-8" aria-labelledby="empty-title">
      <h2 id="empty-title" className="text-2xl font-bold text-ink">
        No recordings yet
      </h2>
      <p className="mt-2 text-ink-muted">
        Recordings arrive from the phone app, which records and transcribes them.
      </p>
      <ol className="mt-4 list-decimal space-y-2 pl-6 text-ink">
        <li>Install ScribeWorks on your phone.</li>
        <li>
          Sign in to <code className="font-mono font-semibold">{window.location.host}</code> with
          this Google account.
        </li>
        <li>Record, import a file, or connect a recorder.</li>
      </ol>
    </section>
  );
}
