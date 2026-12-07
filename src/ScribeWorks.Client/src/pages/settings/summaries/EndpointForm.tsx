import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { CheckIcon, LockIcon } from '../../../components/icons';
import { summarySettingsApi } from '../../../api/summarySettings';
import type { SummaryEndpoint, TestConnectionResult } from '../../../api/summarySettingsTypes';
import type { SummaryDraft } from './summaryDraft';

const presets: { name: string; baseUrl: string; keyHidden: boolean }[] = [
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyHidden: false },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keyHidden: false },
  { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', keyHidden: true },
  { name: 'llama.cpp', baseUrl: 'http://localhost:8080/v1', keyHidden: true },
];

function Locked({ name }: { name: string }) {
  return (
    <p className="flex items-center gap-1.5 text-meta text-ink-muted">
      <LockIcon size={14} />
      <span>
        Set by <span className="font-mono">{name}</span>. Change it there and restart.
      </span>
    </p>
  );
}

// W12: the one endpoint for the server. A field an environment variable sets is read-only and says which variable.
export function EndpointForm({
  endpoint,
  draft,
  errors,
  onDraft,
  onRemoveKey,
}: {
  endpoint: SummaryEndpoint;
  draft: SummaryDraft;
  errors: Record<string, string>;
  onDraft: (patch: Partial<SummaryDraft>) => void;
  onRemoveKey: () => Promise<void>;
}) {
  const [result, setResult] = useState<TestConnectionResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testedWith, setTestedWith] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const locked = endpoint.lockedBy;
  // The Connected pill holds only for the address, key and model that were tested.
  const settingsKey = JSON.stringify([draft.baseUrl, draft.model, draft.apiKey, endpoint.hasKey]);

  async function test() {
    setTesting(true);
    setResult(null);
    setTestedWith(null);
    setTestError(null);
    try {
      const tested = await summarySettingsApi.test({
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey === '' ? null : draft.apiKey,
        model: draft.model,
        contextTokens: Number(draft.contextTokens),
        requestTimeoutSeconds: Number(draft.requestTimeoutSeconds),
      });
      setResult(tested);
      setTestedWith(settingsKey);
    } catch (e) {
      setTestError(e instanceof ApiError ? e.message : 'Could not run the test.');
    } finally {
      setTesting(false);
    }
  }

  const fieldError = (field: string) =>
    errors[field] && (
      <p role="alert" data-testid={`error-${field}`} className="text-meta text-danger">
        {errors[field]}
      </p>
    );

  return (
    <section
      aria-labelledby="llm-title"
      data-testid="summary-endpoint"
      className="panel grid gap-4 p-6"
    >
      <div className="flex items-center gap-2">
        <h2 id="llm-title" className="text-lg font-bold text-ink">
          Language model
        </h2>
        {result?.ok && testedWith === settingsKey && (
          <span
            data-testid="connected-pill"
            className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 text-xs font-bold text-ok"
          >
            <CheckIcon size={12} />
            Connected
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-info-soft px-2 text-xs font-bold text-info">
          <LockIcon size={12} />
          Admins only
        </span>
      </div>
      <p className="text-meta text-ink-muted">
        One OpenAI-compatible endpoint for this server. It works with OpenRouter, OpenAI, and a
        local Ollama or llama.cpp server.
      </p>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Fill in for">
        <span className="text-meta text-ink-muted">Fill in for</span>
        {presets.map((p) => (
          <button
            key={p.name}
            type="button"
            className="btn-ghost"
            disabled={locked.baseUrl !== null}
            onClick={() => onDraft({ baseUrl: p.baseUrl, keyHidden: p.keyHidden })}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div className="grid gap-1">
        <label htmlFor="llm-base-url" className="font-bold text-ink">
          Base URL
        </label>
        <input
          id="llm-base-url"
          className="field"
          value={draft.baseUrl}
          readOnly={locked.baseUrl !== null}
          onChange={(e) => onDraft({ baseUrl: e.target.value })}
        />
        {locked.baseUrl !== null ? (
          <Locked name={locked.baseUrl} />
        ) : (
          <p className="text-meta text-ink-muted">
            Ollama is usually http://localhost:11434/v1 and llama.cpp http://localhost:8080/v1.
          </p>
        )}
        {fieldError('baseUrl')}
      </div>

      {!draft.keyHidden && (
        <div className="grid gap-1" data-testid="llm-key-row">
          <label htmlFor="llm-api-key" className="font-bold text-ink">
            API key
          </label>
          {locked.apiKey !== null ? (
            <>
              <input
                id="llm-api-key"
                className="field"
                readOnly
                value={endpoint.keyHint ? `••••••••••••${endpoint.keyHint}` : ''}
              />
              <Locked name={locked.apiKey} />
            </>
          ) : draft.replacingKey ? (
            <>
              <input
                id="llm-api-key"
                className="field"
                type="password"
                autoComplete="off"
                value={draft.apiKey}
                onChange={(e) => onDraft({ apiKey: e.target.value })}
              />
              <p className="text-meta text-ink-muted">
                Stored on the server and never shown again. Leave it empty for Ollama and llama.cpp.
              </p>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <input
                id="llm-api-key"
                className="field min-w-0 flex-1"
                readOnly
                value={`••••••••••••${endpoint.keyHint ?? ''}`}
              />
              {confirmingRemove ? (
                <span className="inline-flex items-center gap-2 text-meta">
                  <span>Remove the saved key?</span>
                  <button
                    type="button"
                    className="font-bold text-danger"
                    onClick={() => {
                      setConfirmingRemove(false);
                      void onRemoveKey();
                    }}
                  >
                    Yes, remove
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setConfirmingRemove(false)}
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => onDraft({ replacingKey: true })}
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    className="btn-ghost text-danger"
                    onClick={() => setConfirmingRemove(true)}
                  >
                    Remove key
                  </button>
                </>
              )}
            </div>
          )}
          {fieldError('apiKey')}
        </div>
      )}

      <div className="grid gap-1">
        <label htmlFor="llm-model" className="font-bold text-ink">
          Model
        </label>
        <input
          id="llm-model"
          className="field"
          list="llm-models"
          value={draft.model}
          readOnly={locked.model !== null}
          onChange={(e) => onDraft({ model: e.target.value })}
        />
        <datalist id="llm-models">
          {(result?.models ?? []).map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        {locked.model !== null ? (
          <Locked name={locked.model} />
        ) : (
          <p className="text-meta text-ink-muted">
            The list comes from the endpoint. You can also type a name.
          </p>
        )}
        {fieldError('model')}
      </div>

      <div className="grid gap-1">
        <label htmlFor="llm-context" className="font-bold text-ink">
          Context window (tokens)
        </label>
        <input
          id="llm-context"
          className="field w-40"
          type="number"
          min={1}
          value={draft.contextTokens}
          readOnly={locked.contextTokens !== null}
          onChange={(e) => onDraft({ contextTokens: e.target.value })}
        />
        {locked.contextTokens !== null ? (
          <Locked name={locked.contextTokens} />
        ) : (
          <p className="text-meta text-ink-muted">
            Longer transcripts are split into parts that fit. If you're not sure, leave 8,192. It's
            slower but works on every model.
          </p>
        )}
        {fieldError('contextTokens')}
      </div>

      <div className="grid gap-1">
        <label htmlFor="llm-timeout" className="font-bold text-ink">
          Request timeout (seconds)
        </label>
        <input
          id="llm-timeout"
          className="field w-40"
          type="number"
          min={10}
          max={3600}
          value={draft.requestTimeoutSeconds}
          readOnly={locked.requestTimeoutSeconds !== null}
          onChange={(e) => onDraft({ requestTimeoutSeconds: e.target.value })}
        />
        {locked.requestTimeoutSeconds !== null ? (
          <Locked name={locked.requestTimeoutSeconds} />
        ) : (
          <p className="text-meta text-ink-muted">
            How long to wait for one answer. Raise it for a slow local model.
          </p>
        )}
        {fieldError('requestTimeoutSeconds')}
      </div>

      <div className="grid gap-2">
        <div>
          <button
            type="button"
            className="btn-ghost"
            disabled={testing}
            onClick={() => void test()}
          >
            Test connection
          </button>
        </div>
        {result && (
          <div
            role="status"
            data-testid="test-result"
            className={`rounded-panel p-3 text-meta ${result.ok ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger'}`}
          >
            <p className="flex items-center gap-1.5 font-bold">
              {result.ok && <CheckIcon size={14} />}
              {result.message}
            </p>
            <p>{result.detail}</p>
          </div>
        )}
        {testError && (
          <p role="alert" className="text-meta text-danger">
            {testError}
          </p>
        )}
      </div>
    </section>
  );
}
