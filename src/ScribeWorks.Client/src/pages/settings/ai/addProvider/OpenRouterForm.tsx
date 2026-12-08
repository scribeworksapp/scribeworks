import { useEffect, useState } from 'react';
import { aiApi } from '../../../../api/ai';
import type { KeyCheckView } from '../../../../api/aiTypes';
import { Field, Footer, type FormProps } from './shared';
import { errorText, messageOf, OPENROUTER_URL } from './text';

// W8: one key. The privacy switch is the server-wide one, so it saves on its own.
export function OpenRouterForm(props: FormProps) {
  const [apiKey, setApiKey] = useState('');
  const [check, setCheck] = useState<KeyCheckView | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [deny, setDeny] = useState(true);
  const [privacyError, setPrivacyError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    aiApi
      .settings()
      .then((s) => live && setDeny(s.denyDataCollection))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const runCheck = async () => {
    setChecking(true);
    setCheck(null);
    setCheckError(null);
    try {
      setCheck(
        await aiApi.checkKey({
          apiKey: apiKey.trim() || null,
          providerId: props.initial?.id ?? null,
        }),
      );
    } catch (e) {
      setCheckError(errorText(messageOf(e)));
    } finally {
      setChecking(false);
    }
  };

  const togglePrivacy = async (value: boolean) => {
    setPrivacyError(null);
    setDeny(value);
    try {
      const view = await aiApi.setPrivacy({ denyDataCollection: value });
      setDeny(view.denyDataCollection);
    } catch {
      setDeny(!value);
      setPrivacyError('Could not change this setting. Try again.');
    }
  };

  const submit = () =>
    props.save({
      kind: 'openrouter',
      name: props.initial?.name ?? 'OpenRouter',
      baseUrl: OPENROUTER_URL,
      apiKey: apiKey.trim() || null,
      where: 'cloud',
      models: [],
    });

  return (
    <div className="grid gap-3" data-testid="add-provider-openrouter">
      <Field label="OpenRouter key">
        <div className="flex gap-2">
          <input
            className="field min-w-0 flex-1"
            type="password"
            autoComplete="off"
            value={apiKey}
            placeholder={
              props.initial?.keyLast4
                ? `Stored on the server, ends ${props.initial.keyLast4}`
                : 'sk-or-v1-…'
            }
            onChange={(e) => setApiKey(e.target.value)}
          />
          <button type="button" className="btn-ghost" disabled={checking} onClick={runCheck}>
            Check key
          </button>
        </div>
      </Field>
      <p className="text-meta text-ink-muted">
        Stored on the server, encrypted. The browser never sees it again.
      </p>
      {check && (
        <div data-testid="key-check" className="text-meta">
          <p className="font-semibold text-ink">{check.message}</p>
          <p className="text-ink-muted">
            {check.creditLabel}
            {check.limitLabel ? `. ${check.limitLabel}, set on OpenRouter.` : ''}
          </p>
        </div>
      )}
      {checkError && (
        <p role="alert" data-testid="key-check-error" className="text-meta text-danger">
          {checkError}
        </p>
      )}
      <label className="flex items-start gap-2 text-ink">
        <input type="checkbox" checked={deny} onChange={(e) => togglePrivacy(e.target.checked)} />
        <span>
          Only use hosts that don't keep the text
          <span className="block text-meta text-ink-muted">
            Recommended. Hides models whose hosts log or train on prompts.
          </span>
        </span>
      </label>
      {privacyError && (
        <p role="alert" className="text-meta text-danger">
          {privacyError}
        </p>
      )}
      <p className="text-meta text-ink-muted">
        Cloud. Transcript text for any task that uses OpenRouter leaves your network.
      </p>
      <Footer
        editing={!!props.initial}
        busy={props.busy}
        error={props.error}
        onClose={props.onClose}
        onSave={submit}
      />
    </div>
  );
}
