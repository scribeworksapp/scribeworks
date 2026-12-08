// D17: summaries use the Summary task's model, which an admin sets on Settings › AI.
export function ModelsNote({ isAdmin }: { isAdmin: boolean }) {
  return (
    <p className="text-meta text-ink-muted" data-testid="summary-models-note">
      Models are set in{' '}
      {isAdmin ? (
        <a href="/settings/ai" className="underline">
          Settings › AI
        </a>
      ) : (
        'Settings › AI'
      )}
      .
    </p>
  );
}
