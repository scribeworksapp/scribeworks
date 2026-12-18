import type { LocalModelRowView } from '../../../api/transcriptionTypes';
import { CheckIcon, DownloadIcon, TrashIcon } from '../../../components/icons';
import { canRemove } from './canRemove';

const TD = 'px-3 py-2.5 align-top';

type Props = {
  model: LocalModelRowView;
  busy: string | null;
  error: string | null;
  onDownload: () => void;
  onOffer: (offered: boolean) => void;
  onDefault: () => void;
  onRemove: () => void;
};

function Where({ model, busy, onDownload }: Pick<Props, 'model' | 'busy' | 'onDownload'>) {
  switch (model.place) {
    case 'on_instance':
      return (
        <span className="inline-flex items-center gap-1.5">
          <CheckIcon /> On this instance
        </span>
      );
    case 'in_bucket':
      return <span>In the bucket</span>;
    case 'downloading':
      return (
        <span className="inline-flex items-center gap-2">
          <span
            role="progressbar"
            aria-label={`Downloading ${model.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={model.progressPct ?? undefined}
            className="block h-1.5 w-32 overflow-hidden rounded-full bg-edge"
          >
            <span
              className="block h-full bg-signal"
              style={{ width: `${model.progressPct ?? 0}%` }}
            />
          </span>
          <span data-testid="download-percent">
            {model.progressPct === null ? 'Starting…' : `${model.progressPct}%`}
          </span>
        </span>
      );
    case 'not_downloaded':
      if (!model.canOffer && model.greyedReason)
        return (
          <span aria-hidden="true" className="text-ink-muted">
            –
          </span>
        );
      return (
        <button
          type="button"
          className="btn-ghost gap-1.5"
          aria-label={`Download ${model.name}`}
          disabled={busy !== null}
          onClick={onDownload}
        >
          <DownloadIcon /> {busy === 'download' ? 'Starting…' : 'Download'}
        </button>
      );
  }
}

export function LocalModelRow({ model, busy, error, ...on }: Props) {
  const reasonId = `reason-${model.id}`;
  const greyed = !model.canOffer && model.greyedReason !== null;
  return (
    <tr data-testid={`local-model-${model.id}`} className="border-t border-edge">
      <th
        scope="row"
        className={`${TD} text-left ${greyed ? 'font-normal text-ink-muted' : 'font-bold'}`}
      >
        {model.name}
        {model.greyedReason && (
          <span id={reasonId} className="block text-meta font-bold text-wait">
            {model.greyedReason}
          </span>
        )}
        {error && (
          <span role="alert" className="block text-meta font-normal text-danger">
            {error}
          </span>
        )}
      </th>
      <td className={TD}>{model.languagesLabel}</td>
      <td className={`${TD} text-right font-mono text-meta leading-6 whitespace-nowrap`}>
        {model.sizeLabel}
      </td>
      <td className={`${TD} text-right font-mono text-meta leading-6 whitespace-nowrap`}>
        {model.needsLabel}
      </td>
      <td className={TD}>
        <Where model={model} busy={busy} onDownload={on.onDownload} />
      </td>
      <td className={`${TD} text-center`}>
        <input
          type="checkbox"
          className="brand-checkbox"
          aria-label={`Offer ${model.name}`}
          aria-describedby={model.greyedReason ? reasonId : undefined}
          checked={model.offered}
          // A model that is offered can always be taken back, even when this server has become too small for it.
          disabled={(!model.canOffer && !model.offered) || busy !== null}
          onChange={(e) => on.onOffer(e.target.checked)}
        />
      </td>
      <td className={`${TD} text-center`}>
        <input
          type="radio"
          className="mt-1 size-4 accent-signal"
          name="local-default-model"
          aria-label={`Use ${model.name} as the default`}
          aria-describedby={model.greyedReason ? reasonId : undefined}
          checked={model.isDefault}
          disabled={!model.offered || busy !== null}
          onChange={on.onDefault}
        />
      </td>
      <td className={`${TD} whitespace-nowrap text-right`}>
        {canRemove(model) && (
          <button
            type="button"
            className="btn-ghost"
            aria-label={`Remove ${model.name}`}
            disabled={busy !== null}
            onClick={on.onRemove}
          >
            <TrashIcon />
          </button>
        )}
      </td>
    </tr>
  );
}
