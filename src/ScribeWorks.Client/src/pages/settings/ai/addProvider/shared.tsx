import type { ReactNode } from 'react';
import type { AddProviderRequest, ProviderView } from '../../../../api/aiTypes';

export type FormProps = {
  // The provider being edited, if any. Its key is never sent to the browser.
  initial?: ProviderView;
  busy: boolean;
  error: string | null;
  save: (request: AddProviderRequest) => void;
  onClose: () => void;
};

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm text-ink-muted">
      {label}
      {children}
    </label>
  );
}

export function Footer({
  editing,
  busy,
  error,
  onClose,
  onSave,
}: Pick<FormProps, 'busy' | 'error' | 'onClose'> & { editing: boolean; onSave: () => void }) {
  return (
    <>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 border-t border-edge pt-4">
        <button
          type="button"
          className="btn-ghost"
          data-testid="add-provider-cancel"
          onClick={onClose}
        >
          Cancel
        </button>
        <button type="button" className="btn-signal" disabled={busy} onClick={onSave}>
          {editing ? 'Save provider' : 'Add provider'}
        </button>
      </div>
    </>
  );
}
