import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../../api/client';
import { summaryTemplatesApi } from '../../../api/summaryTemplates';
import type {
  SaveTemplateRequest,
  TemplateScope,
  TemplateView,
} from '../../../api/summaryTemplatesTypes';
import { newSectionKey, SectionList, type SectionDraft } from './SectionList';
import { TryItPanel } from './TryItPanel';

const LIST = '/settings/summary-templates';

type Draft = {
  name: string;
  scope: TemplateScope;
  whenToUse: string;
  inDetect: boolean;
  sections: SectionDraft[];
  instructions: string;
};

function toDraft(view: TemplateView, scopeHint: TemplateScope | null): Draft {
  const scope = view.id === null && view.canChooseScope && scopeHint ? scopeHint : view.scope;
  return {
    name: view.name,
    scope,
    whenToUse: view.whenToUse,
    inDetect: view.inDetect,
    sections: view.sections.map((s) => ({ key: newSectionKey(), ...s })),
    instructions: view.instructions,
  };
}

const toRequest = (d: Draft): SaveTemplateRequest => ({
  name: d.name,
  scope: d.scope,
  whenToUse: d.whenToUse,
  inDetect: d.inDetect,
  sections: d.sections.map(({ heading, instruction }) => ({ heading, instruction })),
  instructions: d.instructions,
});

// Settings > Summary templates > one template (W15). The server decides what is allowed: the buttons follow can*.
export function TemplateEditorPage() {
  const { id = '' } = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const [view, setView] = useState<TemplateView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const scopeHint: TemplateScope | null = query.get('scope') === 'server' ? 'server' : null;

  useEffect(() => {
    let live = true;
    (id === 'new' ? summaryTemplatesApi.blank() : summaryTemplatesApi.get(id))
      .then((loaded) => {
        if (!live) return;
        setView(loaded);
        setDraft(toDraft(loaded, scopeHint));
      })
      .catch((e: unknown) => {
        if (live) setLoadError(e instanceof ApiError ? e.message : 'Could not load the template.');
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const crumbs = (title: string) => (
    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-meta">
      <Link to={LIST} className="font-bold text-signal-text hover:underline">
        Summary templates
      </Link>
      <span aria-hidden className="text-ink-faint">
        ›
      </span>
      <span className="text-ink-muted">{title}</span>
    </nav>
  );

  if (loadError)
    return (
      <section
        aria-label="Template editor"
        data-testid="summary-template-editor"
        className="grid gap-4"
      >
        {crumbs('Template')}
        <p role="alert" className="text-meta text-danger">
          {loadError}
        </p>
      </section>
    );
  if (!view || !draft)
    return (
      <section aria-label="Template editor" data-testid="summary-template-editor">
        <p className="text-meta text-ink-muted">Loading template…</p>
      </section>
    );

  const readOnly = !view.canEdit;
  const patch = (change: Partial<Draft>) => setDraft({ ...draft, ...change });

  async function run(action: () => Promise<unknown>, onDone: () => void) {
    setError(null);
    setFieldErrors({});
    try {
      await action();
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.field) setFieldErrors({ [e.field]: e.message });
      else setError(e instanceof ApiError ? e.message : 'That did not work.');
    }
  }

  const save = () =>
    run(
      () =>
        view!.id === null
          ? summaryTemplatesApi.create(toRequest(draft!))
          : summaryTemplatesApi.update(view!.id, toRequest(draft!)),
      () => navigate(LIST),
    );

  const reset = () =>
    run(
      () =>
        summaryTemplatesApi.reset(view!.id!).then((v) => {
          setView(v);
          setDraft(toDraft(v, null));
        }),
      () => undefined,
    );

  const remove = () =>
    run(
      () => summaryTemplatesApi.remove(view!.id!),
      () => navigate(LIST),
    );

  const fieldError = (field: string) =>
    fieldErrors[field] && (
      <p role="alert" data-testid={`error-${field}`} className="text-meta text-danger">
        {fieldErrors[field]}
      </p>
    );

  const isBuiltIn = view.kind === 'builtIn';

  return (
    <section
      aria-label="Template editor"
      data-testid="summary-template-editor"
      className="grid gap-4"
    >
      {crumbs(view.id === null ? 'New template' : view.name)}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <form
          className="panel grid gap-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!readOnly) void save();
          }}
        >
          <div className="grid gap-1">
            <label htmlFor="tpl-name" className="font-bold text-ink">
              Name
            </label>
            <input
              id="tpl-name"
              className="field"
              maxLength={60}
              value={draft.name}
              readOnly={readOnly}
              onChange={(e) => patch({ name: e.target.value })}
            />
            {fieldError('name')}
          </div>

          {view.canChooseScope && !readOnly && (
            <fieldset className="grid gap-1">
              <legend className="font-bold text-ink">Who can use it</legend>
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="tpl-scope"
                    checked={draft.scope === 'server'}
                    onChange={() => patch({ scope: 'server' })}
                  />
                  Everyone on this server
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="tpl-scope"
                    checked={draft.scope === 'personal'}
                    onChange={() => patch({ scope: 'personal' })}
                  />
                  Just me
                </label>
              </div>
              <p className="text-meta text-ink-muted">
                Only admins can make server templates. For everyone else this is always "Just me".
              </p>
              {fieldError('scope')}
            </fieldset>
          )}

          <div className="grid gap-1">
            <label htmlFor="tpl-when" className="font-bold text-ink">
              When to use it
            </label>
            <input
              id="tpl-when"
              className="field"
              value={draft.whenToUse}
              readOnly={readOnly}
              onChange={(e) => patch({ whenToUse: e.target.value })}
            />
            <p className="text-meta text-ink-muted">
              Detect reads this to choose a template. Write it the way you'd explain it to a
              colleague.
            </p>
            {fieldError('whenToUse')}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.inDetect}
                disabled={readOnly}
                onChange={(e) => patch({ inDetect: e.target.checked })}
              />
              Detect may choose this template
            </label>
          </div>

          <div className="grid gap-1">
            <h2 className="font-bold text-ink">Sections</h2>
            <SectionList
              sections={draft.sections}
              readOnly={readOnly}
              onChange={(sections) => patch({ sections })}
            />
            {fieldError('sections')}
          </div>

          <div className="grid gap-1">
            <label htmlFor="tpl-instructions" className="font-bold text-ink">
              Instructions
            </label>
            <textarea
              id="tpl-instructions"
              className="field min-h-24"
              value={draft.instructions}
              readOnly={readOnly}
              onChange={(e) => patch({ instructions: e.target.value })}
            />
            <p className="text-meta text-ink-muted">
              Sent with every part of the transcript. ScribeWorks adds the output format, the times
              and the language.
            </p>
            {fieldError('instructions')}
          </div>

          {error && (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!readOnly && (
              <button type="submit" className="btn-signal">
                Save
              </button>
            )}
            <Link to={LIST} className="btn-ghost">
              Cancel
            </Link>
            <span className="flex-1" />
            {view.canReset && isBuiltIn && (
              <button
                type="button"
                className="btn-ghost font-bold text-danger"
                onClick={() => void reset()}
              >
                Reset to built-in
              </button>
            )}
            {view.canDelete && !isBuiltIn && !confirmingDelete && (
              <button
                type="button"
                className="btn-ghost font-bold text-danger"
                onClick={() => setConfirmingDelete(true)}
              >
                Delete template
              </button>
            )}
            {view.canDelete && !isBuiltIn && confirmingDelete && (
              <span className="flex items-center gap-2">
                <span className="text-meta">Delete {view.name}?</span>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setConfirmingDelete(false)}
                >
                  Keep it
                </button>
                <button
                  type="button"
                  className="btn-ghost font-bold text-danger"
                  onClick={() => void remove()}
                >
                  Yes, delete
                </button>
              </span>
            )}
          </div>
        </form>
        <TryItPanel template={toRequest(draft)} recordings={view.recordings} />
      </div>
    </section>
  );
}
