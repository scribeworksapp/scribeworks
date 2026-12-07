import type { SectionProps } from '../../SettingsPage';

// Settings > Usage. TODO: replaced by the real screen (months, cards, by task, by person).
export function UsageSection(props: SectionProps) {
  void props;
  return (
    <section data-testid="usage-page" aria-label="Usage">
      <h2 className="text-lg font-bold">Usage</h2>
      <p className="text-meta text-ink-muted">Tokens and cost.</p>
    </section>
  );
}
