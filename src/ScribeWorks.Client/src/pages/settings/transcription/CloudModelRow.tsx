import type { CloudModelRowView } from '../../../api/transcriptionTypes';
import { TrashIcon } from '../../../components/icons';
import { WherePill } from '../ai/section/WherePill';

const TD = 'px-3 py-2.5 align-top';

type Props = {
  model: CloudModelRowView;
  busy: boolean;
  error: string | null;
  onOffer: (offered: boolean) => void;
  onDefault: () => void;
  onRemove: () => void;
};

export function CloudModelRow({ model, busy, error, onOffer, onDefault, onRemove }: Props) {
  return (
    <tr data-testid={`cloud-model-${model.ref}`} className="border-t border-edge">
      <th scope="row" className={`${TD} text-left font-bold`}>
        {model.modelLabel}
        {model.modelLabel !== model.modelId && (
          <span className="block font-mono text-meta font-normal text-ink-muted">
            {model.modelId}
          </span>
        )}
        {error && (
          <span role="alert" className="block text-meta font-normal text-danger">
            {error}
          </span>
        )}
      </th>
      <td className={TD}>
        <span className="grid justify-items-start gap-1">
          {model.providerName}
          <WherePill where="cloud" />
        </span>
      </td>
      <td className={TD}>{model.languagesLabel}</td>
      <td className={`${TD} text-right font-mono text-meta leading-6 whitespace-nowrap`}>
        {model.priceLabel ?? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">No price listed</span>
          </>
        )}
      </td>
      <td className={`${TD} text-center`}>
        <input
          type="checkbox"
          className="brand-checkbox"
          aria-label={`Offer ${model.modelLabel}`}
          checked={model.offered}
          // A model that is offered can always be taken back.
          disabled={busy}
          onChange={(e) => onOffer(e.target.checked)}
        />
      </td>
      <td className={`${TD} text-center`}>
        <input
          type="radio"
          className="mt-1 size-4 accent-signal"
          name="default-model"
          aria-label={`Use ${model.modelLabel} as the default`}
          checked={model.isDefault}
          disabled={!model.offered || busy}
          onChange={onDefault}
        />
      </td>
      <td className={`${TD} whitespace-nowrap text-right`}>
        <button
          type="button"
          className="btn-ghost"
          aria-label={`Remove ${model.modelLabel}`}
          disabled={busy}
          onClick={onRemove}
        >
          <TrashIcon />
        </button>
      </td>
    </tr>
  );
}
