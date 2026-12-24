// "Microphone: MacBook Pro Microphone ▾": the one in use, and the others to change to.
export function MicrophonePicker({
  microphones,
  deviceId,
  onPick,
}: {
  microphones: MediaDeviceInfo[];
  deviceId: string | undefined;
  onPick: (deviceId: string) => void;
}) {
  if (microphones.length === 0) return null;
  return (
    <span className="ml-auto flex min-w-0 items-center gap-1 text-meta text-ink-muted">
      Microphone:
      <select
        aria-label="Microphone"
        className="min-w-0 cursor-pointer truncate rounded-sm bg-panel font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        value={deviceId}
        onChange={(event) => onPick(event.target.value)}
      >
        {microphones.map((microphone) => (
          <option key={microphone.deviceId} value={microphone.deviceId}>
            {microphone.label}
          </option>
        ))}
      </select>
    </span>
  );
}
