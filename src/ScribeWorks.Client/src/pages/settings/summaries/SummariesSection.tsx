import { useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { summarySettingsApi } from '../../../api/summarySettings';
import type { SummarySettings } from '../../../api/summarySettingsTypes';
import { EndpointForm } from './EndpointForm';
import { PrivacyNote } from './PrivacyNote';
import { SummaryDefaults } from './SummaryDefaults';
import { draftFrom, type SummaryDraft } from './summaryDraft';
import { YourDefault } from './YourDefault';

// Settings > Summaries (W12, W13, W16). The server decides who is an admin: the endpoint fields and the server defaults
// show only when the response carries them.
export function SummariesSection() {
  const [settings, setSettings] = useState<SummarySettings | null>(null);
  const [draft, setDraft] = useState<SummaryDraft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let live = true;
    summarySettingsApi
      .get()
      .then((view) => {
        if (!live) return;
        setSettings(view);
        if (view.admin) setDraft(draftFrom(view.admin.endpoint, view.admin.defaults));
      })
      .catch((e: unknown) => {
        if (live) setLoadError(e instanceof ApiError ? e.message : 'Could not load the settings.');
      });
    return () => {
      live = false;
    };
  }, []);

  async function save(clearApiKey = false) {
    if (!draft) return;
    setErrors({});
    setSaveError(null);
    setSaved(false);
    try {
      const view = await summarySettingsApi.save({
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey === '' || clearApiKey ? null : draft.apiKey,
        model: draft.model,
        contextTokens: Number(draft.contextTokens),
        requestTimeoutSeconds: Number(draft.requestTimeoutSeconds),
        autoSummarise: draft.autoSummarise,
        newPeopleMode: draft.newPeopleMode,
        newPeopleTemplateId: draft.newPeopleMode === 'fixed' ? draft.newPeopleTemplateId : null,
        ...(clearApiKey ? { clearApiKey: true } : {}),
      });
      setSettings(view);
      if (view.admin) setDraft(draftFrom(view.admin.endpoint, view.admin.defaults));
      setSaved(true);
    } catch (e) {
      if (e instanceof ApiError && e.field) setErrors({ [e.field]: e.message });
      else setSaveError(e instanceof ApiError ? e.message : 'Could not save.');
    }
  }

  const patch = (change: Partial<SummaryDraft>) => {
    setSaved(false);
    setDraft((current) => (current ? { ...current, ...change } : current));
  };

  if (loadError) {
    return (
      <section aria-label="Summaries" data-testid="settings-summaries">
        <p role="alert" className="text-meta text-danger">
          {loadError}
        </p>
      </section>
    );
  }
  if (!settings) {
    return (
      <section aria-label="Summaries" data-testid="settings-summaries">
        <p className="text-meta text-ink-muted">Loading summaries…</p>
      </section>
    );
  }

  const admin = settings.admin;
  return (
    <section aria-label="Summaries" data-testid="settings-summaries" className="grid gap-4">
      <YourDefault value={settings.yourDefault} onSaved={(view) => setSettings(view)} />
      {admin && draft && (
        <EndpointForm
          endpoint={admin.endpoint}
          draft={draft}
          errors={errors}
          onDraft={patch}
          onRemoveKey={() => save(true)}
        />
      )}
      <PrivacyNote privacy={settings.privacy} isAdmin={admin !== null} />
      {admin && draft && (
        <>
          <SummaryDefaults
            draft={draft}
            defaults={admin.defaults}
            templates={settings.yourDefault.templates}
            errors={errors}
            onDraft={patch}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-signal" onClick={() => void save()}>
              Save
            </button>
            <span className="text-meta text-ink-muted">
              Changes apply to new summaries. Existing ones aren't redone.
            </span>
            {saved && (
              <span role="status" className="text-meta text-ok">
                Saved
              </span>
            )}
          </div>
          {saveError && (
            <p role="alert" className="text-meta text-danger">
              {saveError}
            </p>
          )}
        </>
      )}
    </section>
  );
}
