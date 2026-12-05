import type {
  DefaultTemplateOption,
  SummaryAdminDefaults,
} from '../../../api/summarySettingsTypes';
import { BackfillRow } from './BackfillRow';
import type { SummaryDraft } from './summaryDraft';

// W12: the server-wide defaults. They apply to new summaries and to people who haven't chosen their own.
export function SummaryDefaults({
  draft,
  defaults,
  templates,
  errors,
  onDraft,
}: {
  draft: SummaryDraft;
  defaults: SummaryAdminDefaults;
  templates: DefaultTemplateOption[];
  errors: Record<string, string>;
  onDraft: (patch: Partial<SummaryDraft>) => void;
}) {
  const fixed = draft.newPeopleMode === 'fixed';
  const chosen = draft.newPeopleTemplateId ?? templates[0]?.id ?? null;
  return (
    <section
      aria-labelledby="defaults-title"
      data-testid="summary-defaults"
      className="panel grid gap-4 p-6"
    >
      <h2 id="defaults-title" className="text-lg font-bold text-ink">
        Defaults
      </h2>
      <label className="grid gap-1">
        <span className="flex items-center gap-2 font-bold text-ink">
          <input
            type="checkbox"
            checked={draft.autoSummarise}
            onChange={(e) => onDraft({ autoSummarise: e.target.checked })}
          />
          Summarise automatically
        </span>
        <span className="pl-6 text-meta text-ink-muted">
          After each upload. Turn off to summarise only when someone presses Summarise. Worth it on
          a paid endpoint.
        </span>
      </label>

      <div className="grid gap-1">
        <label htmlFor="new-people-mode" className="font-bold text-ink">
          Default for new people
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="new-people-mode"
            className="field"
            value={draft.newPeopleMode}
            onChange={(e) =>
              onDraft({
                newPeopleMode: e.target.value === 'fixed' ? 'fixed' : 'detect',
                newPeopleTemplateId: e.target.value === 'fixed' ? chosen : null,
              })
            }
          >
            <option value="detect">Detect the type</option>
            <option value="fixed">Always use a template</option>
          </select>
          {fixed && (
            <select
              aria-label="Template for new people"
              className="field"
              value={chosen ?? ''}
              onChange={(e) => onDraft({ newPeopleTemplateId: e.target.value })}
            >
              {templates
                .filter((t) => t.kind !== 'personal')
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          )}
        </div>
        <p className="text-meta text-ink-muted">
          It applies to people who haven't chosen their own.
        </p>
        {errors.newPeopleTemplateId && (
          <p role="alert" data-testid="error-newPeopleTemplateId" className="text-meta text-danger">
            {errors.newPeopleTemplateId}
          </p>
        )}
        {errors.newPeopleMode && (
          <p role="alert" data-testid="error-newPeopleMode" className="text-meta text-danger">
            {errors.newPeopleMode}
          </p>
        )}
      </div>

      <div className="grid gap-1">
        <span className="font-bold text-ink">Summary language</span>
        <span className="text-meta text-ink-muted">
          Same as the transcript. A Thai recording gets a Thai summary.
        </span>
      </div>

      <BackfillRow initial={defaults.backfill} />
    </section>
  );
}
