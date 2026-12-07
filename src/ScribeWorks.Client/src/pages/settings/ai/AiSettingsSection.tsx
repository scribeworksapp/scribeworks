import type { SectionProps } from '../../SettingsPage';

// Settings > AI. TODO: replaced by the real screen (providers, per-task models, privacy switch).
export function AiSettingsSection(props: SectionProps) {
  void props;
  return (
    <section data-testid="ai-settings" aria-label="AI">
      <h2 className="text-lg font-bold">AI</h2>
      <p className="text-meta text-ink-muted">Models for summaries and clean-up.</p>
    </section>
  );
}
