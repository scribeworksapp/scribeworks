// The add and edit provider dialog. TODO: replaced by the real dialog; keeps its props and hooks.
export function AddProviderDialog({
  providerId,
  onSaved,
  onClose,
}: {
  providerId?: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  void providerId;
  void onSaved;
  return (
    <div role="dialog" aria-label="Add a provider" data-testid="add-provider" className="panel p-4">
      <h3 className="font-bold">Add a provider</h3>
      <button
        type="button"
        className="btn-ghost"
        data-testid="add-provider-cancel"
        onClick={onClose}
      >
        Cancel
      </button>
    </div>
  );
}
