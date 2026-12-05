// The Invite people dialog on Settings > People. Renders nothing until the real dialog replaces it.
// TODO: draw the invite dialog (W9).
export function InviteDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  void open;
  void onClose;
  void onCreated;
  return null;
}
