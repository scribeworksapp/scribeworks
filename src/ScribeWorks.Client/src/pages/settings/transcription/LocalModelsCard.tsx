import { useState } from 'react';
import { transcriptionApi } from '../../../api/transcription';
import type { LocalModelRowView, TranscriptionAdminView } from '../../../api/transcriptionTypes';
import { LocalModelRow } from './LocalModelRow';
import { RemoveModelDialog } from './RemoveModelDialog';
import { transcriptionErrorText } from './transcriptionErrors';

type Props = { view: TranscriptionAdminView; onUpdated: (view: TranscriptionAdminView) => void };
type Working = { ref: string; action: string };

const TH = 'px-3 py-2 text-left text-xs font-bold uppercase text-ink-muted';

// W1 to W3 and W7: the models this server runs itself. Every figure and label comes from the server; a write answers
// with the whole page view, which goes back up through onUpdated. A refused write leaves the row as it was.
export function LocalModelsCard({ view, onUpdated }: Props) {
  const [working, setWorking] = useState<Working | null>(null);
  const [rowError, setRowError] = useState<{ ref: string; text: string } | null>(null);
  const [removing, setRemoving] = useState<LocalModelRowView | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const run = (
    model: LocalModelRowView,
    action: string,
    call: () => Promise<TranscriptionAdminView>,
    failed: (text: string) => void,
    done: () => void = () => undefined,
  ) => {
    setWorking({ ref: model.ref, action });
    setRowError(null);
    call().then(
      (next) => {
        setWorking(null);
        done();
        onUpdated(next);
      },
      (e: unknown) => {
        setWorking(null);
        failed(transcriptionErrorText(e));
      },
    );
  };
  const rowFailed = (model: LocalModelRowView) => (text: string) =>
    setRowError({ ref: model.ref, text });

  const remove = (model: LocalModelRowView) => {
    setRemoveError(null);
    run(
      model,
      'remove',
      () => transcriptionApi.removeLocal(model.id),
      setRemoveError,
      () => setRemoving(null),
    );
  };

  return (
    <section
      aria-labelledby="local-models-title"
      data-testid="local-models-card"
      className="panel grid gap-3 p-4"
    >
      <div>
        <h3 id="local-models-title" className="text-base font-bold text-ink">
          Models on this server
        </h3>
        <p className="text-meta text-ink-muted">
          Run here with sherpa-onnx. Download one, then offer it to people.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full" data-testid="local-models">
          <thead>
            <tr>
              <th className={TH}>Model</th>
              <th className={TH}>Languages</th>
              <th className={`${TH} text-right`}>Size</th>
              <th className={`${TH} text-right`}>Needs</th>
              <th className={TH}>Where it is</th>
              <th className={`${TH} text-center`}>Offer</th>
              <th className={`${TH} text-center`}>Default</th>
              <th className={TH}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {view.localModels.map((m) => {
              const mine = working?.ref === m.ref;
              return (
                <LocalModelRow
                  key={m.ref}
                  model={m}
                  busy={mine ? working.action : working ? 'other' : null}
                  error={rowError?.ref === m.ref ? rowError.text : null}
                  onDownload={() =>
                    run(m, 'download', () => transcriptionApi.download(m.id), rowFailed(m))
                  }
                  onOffer={(offered) =>
                    run(
                      m,
                      'offer',
                      () => transcriptionApi.offer({ ref: m.ref, offered }),
                      rowFailed(m),
                    )
                  }
                  onDefault={() =>
                    run(
                      m,
                      'default',
                      () => transcriptionApi.setDefault({ ref: m.ref }),
                      rowFailed(m),
                    )
                  }
                  onRemove={() => {
                    setRemoveError(null);
                    setRemoving(m);
                  }}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid gap-1 border-t border-edge pt-3 text-meta text-ink-muted">
        <p className="flex flex-wrap gap-x-5">
          <span data-testid="transcription-memory">{view.memoryLabel}</span>
          {view.instancesLabel && <span>{view.instancesLabel}</span>}
          <span>{view.storageLabel}</span>
        </p>
        {view.storageNote && <p>{view.storageNote}</p>}
      </div>
      {removing && (
        <RemoveModelDialog
          name={removing.name}
          busy={working?.action === 'remove'}
          error={removeError}
          onConfirm={() => remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </section>
  );
}
