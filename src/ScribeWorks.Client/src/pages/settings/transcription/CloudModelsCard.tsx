import { useEffect, useRef, useState } from 'react';
import { transcriptionApi } from '../../../api/transcription';
import type { CloudModelRowView, TranscriptionAdminView } from '../../../api/transcriptionTypes';
import { PlusIcon } from '../../../components/icons';
import { AddCloudModelDialog } from './AddCloudModelDialog';
import { AllowCloudDialog } from './AllowCloudDialog';
import { CloudModelRow } from './CloudModelRow';
import { CloudSwitch } from './CloudSwitch';
import { RemoveCloudModelDialog } from './RemoveCloudModelDialog';
import { transcriptionErrorText } from './transcriptionErrors';

type Props = { view: TranscriptionAdminView; onUpdated: (view: TranscriptionAdminView) => void };
type Working = { ref: string | null; action: string };

const TH = 'px-3 py-2 text-left text-xs font-bold uppercase text-ink-muted';

// The hosted speech models. Every label and price comes from the server; a write answers with the whole page view,
// which goes back up through onUpdated. A refused write leaves everything as it was.
export function CloudModelsCard({ view, onUpdated }: Props) {
  const [working, setWorking] = useState<Working | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ ref: string; text: string } | null>(null);
  const [allowing, setAllowing] = useState(false);
  const [allowError, setAllowError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [removingRef, setRemovingRef] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // The page can change under an open dialog: another admin allowed cloud models, turned them off, or removed the model.
  if (allowing && view.cloudAllowed) setAllowing(false);
  if (adding && !view.cloudAllowed) setAdding(false);
  const removing = view.cloudModels.find((m) => m.ref === removingRef) ?? null;
  if (removingRef !== null && removing === null) setRemovingRef(null);

  // A dialog gives focus back to the button that opened it. That button can be gone, or can't take it.
  const asking = allowing || adding || removing !== null;
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current && !asking && document.activeElement === document.body)
      title.current?.focus();
    asked.current = asking;
  }, [asking]);

  const run = (
    next: Working,
    call: () => Promise<TranscriptionAdminView>,
    failed: (text: string) => void,
    done: () => void = () => undefined,
  ) => {
    setWorking(next);
    setSwitchError(null);
    setRowError(null);
    call().then(
      (written) => {
        setWorking(null);
        done();
        onUpdated(written);
      },
      (e: unknown) => {
        setWorking(null);
        failed(transcriptionErrorText(e));
      },
    );
  };
  const rowFailed = (model: CloudModelRowView) => (text: string) =>
    setRowError({ ref: model.ref, text });

  const setAllowed = (allowed: boolean, failed: (text: string) => void, done?: () => void) =>
    run(
      { ref: null, action: 'allowed' },
      () => transcriptionApi.setCloudAllowed({ allowed }),
      failed,
      done,
    );

  const toggle = () => {
    if (view.cloudAllowed) {
      setAllowed(false, setSwitchError);
    } else {
      setAllowError(null);
      setAllowing(true);
    }
  };

  const busy = working !== null;
  const showList = view.cloudAllowed || view.cloudModels.length > 0;

  return (
    <section
      aria-labelledby="cloud-models-title"
      data-testid="cloud-models-card"
      className="panel grid gap-3 p-4"
    >
      <div>
        <h3
          ref={title}
          id="cloud-models-title"
          tabIndex={-1}
          className="text-base font-bold text-ink outline-none"
        >
          Cloud speech models
        </h3>
        <p className="text-meta text-ink-muted">
          Reached through the providers in Settings › AI. The meeting audio leaves this server.
        </p>
      </div>
      <CloudSwitch
        allowed={view.cloudAllowed}
        note={view.cloudNote}
        busy={working?.action === 'allowed' && !allowing}
        disabled={busy}
        onToggle={toggle}
      />
      {switchError && (
        <p role="alert" className="text-meta text-danger">
          {switchError}
        </p>
      )}
      {showList && (
        // relative: without it the hidden "Actions" heading is placed outside this box and widens the whole page.
        <div className="relative overflow-x-auto">
          <table className="w-full" data-testid="cloud-models">
            <thead>
              <tr>
                <th className={TH}>Model</th>
                <th className={TH}>Provider</th>
                <th className={TH}>Languages</th>
                <th className={`${TH} text-right`}>Price</th>
                <th className={`${TH} text-center`}>Offer</th>
                <th className={`${TH} text-center`}>Default</th>
                <th className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {view.cloudModels.map((m) => (
                <CloudModelRow
                  key={m.ref}
                  model={m}
                  busy={busy}
                  error={rowError?.ref === m.ref ? rowError.text : null}
                  onOffer={(offered) =>
                    run(
                      { ref: m.ref, action: 'offer' },
                      () => transcriptionApi.offer({ ref: m.ref, offered }),
                      rowFailed(m),
                    )
                  }
                  onDefault={() =>
                    run(
                      { ref: m.ref, action: 'default' },
                      () => transcriptionApi.setDefault({ ref: m.ref }),
                      rowFailed(m),
                    )
                  }
                  onRemove={() => {
                    setRemoveError(null);
                    setRemovingRef(m.ref);
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view.cloudAllowed && (
        <div>
          <button
            type="button"
            className="btn-ghost gap-1.5"
            disabled={busy}
            onClick={() => {
              setAddError(null);
              setAdding(true);
            }}
          >
            <PlusIcon /> Add a cloud speech model
          </button>
        </div>
      )}
      {allowing && (
        <AllowCloudDialog
          busy={working?.action === 'allowed'}
          error={allowError}
          onConfirm={() => {
            setAllowError(null);
            setAllowed(true, setAllowError, () => setAllowing(false));
          }}
          onCancel={() => setAllowing(false)}
        />
      )}
      {adding && (
        <AddCloudModelDialog
          providers={view.providers}
          added={view.cloudModels}
          busy={working?.action === 'add'}
          error={addError}
          onAdd={(providerId, modelId) => {
            setAddError(null);
            run(
              { ref: null, action: 'add' },
              () => transcriptionApi.addCloud({ providerId, modelId }),
              setAddError,
              () => setAdding(false),
            );
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {removing && (
        <RemoveCloudModelDialog
          name={removing.modelLabel}
          busy={working?.action === 'remove'}
          error={removeError}
          onConfirm={() => {
            setRemoveError(null);
            run(
              { ref: removing.ref, action: 'remove' },
              () => transcriptionApi.removeCloud(removing.ref),
              setRemoveError,
              () => setRemovingRef(null),
            );
          }}
          onCancel={() => setRemovingRef(null)}
        />
      )}
    </section>
  );
}
