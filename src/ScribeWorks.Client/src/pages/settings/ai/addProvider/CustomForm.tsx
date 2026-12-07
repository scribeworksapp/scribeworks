import { useState } from 'react';
import type { AiWhere } from '../../../../api/aiTypes';
import { Field, Footer, type FormProps } from './shared';

// W9: any OpenAI-compatible URL. The server has no model list here, so the model is typed.
const toInt = (s: string) => {
  const n = Number.parseInt(s.replace(/[,\s]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const toPrice = (s: string) => {
  const n = Number.parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export function CustomForm(props: FormProps) {
  const first = props.initial?.models[0];
  const [name, setName] = useState(props.initial?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(props.initial?.address ?? '');
  const [key, setKey] = useState('');
  const [model, setModel] = useState(first?.modelId ?? '');
  const [context, setContext] = useState(first?.contextTokens ? String(first.contextTokens) : '');
  const [priceIn, setPriceIn] = useState('');
  const [priceOut, setPriceOut] = useState('');
  const [where, setWhere] = useState<AiWhere>(props.initial?.where ?? 'cloud');

  const submit = () =>
    props.save({
      kind: 'custom',
      name: name.trim(),
      baseUrl: baseUrl.trim(),
      apiKey: key.trim() || null,
      where,
      models: model.trim()
        ? [
            {
              modelId: model.trim(),
              contextTokens: toInt(context),
              priceInPerMillion: toPrice(priceIn),
              priceOutPerMillion: toPrice(priceOut),
            },
          ]
        : [],
    });

  return (
    <div className="grid gap-3" data-testid="add-provider-custom">
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Base URL">
        <input className="field" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
      </Field>
      <Field label="Key">
        <input
          className="field"
          type="password"
          autoComplete="off"
          value={key}
          placeholder={
            props.initial?.keyLast4 ? `Stored on the server, ends ${props.initial.keyLast4}` : ''
          }
          onChange={(e) => setKey(e.target.value)}
        />
      </Field>
      <Field label="Model">
        <input className="field" value={model} onChange={(e) => setModel(e.target.value)} />
      </Field>
      <p className="text-meta text-ink-muted">This server has no model list, so type it.</p>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Context length">
          <input
            className="field"
            inputMode="numeric"
            value={context}
            onChange={(e) => setContext(e.target.value)}
          />
        </Field>
        <Field label="$ in / M tokens">
          <input
            className="field"
            inputMode="decimal"
            value={priceIn}
            onChange={(e) => setPriceIn(e.target.value)}
          />
        </Field>
        <Field label="$ out / M tokens">
          <input
            className="field"
            inputMode="decimal"
            value={priceOut}
            onChange={(e) => setPriceOut(e.target.value)}
          />
        </Field>
      </div>
      <fieldset className="grid gap-1 text-ink">
        <legend className="text-sm text-ink-muted">Where does it run?</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="where"
            checked={where === 'local'}
            onChange={() => setWhere('local')}
          />
          On my network
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="where"
            checked={where === 'cloud'}
            onChange={() => setWhere('cloud')}
          />
          Outside it (cloud)
        </label>
      </fieldset>
      <p className="text-meta text-ink-muted">
        Prices are optional. Without them, this model shows tokens but no cost.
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
