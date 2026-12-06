import { useState } from 'react';
import type { CleanupMode, CleanupView } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';
import { useRunCleanup } from './useRunCleanup';

export type ModeMenuProps = {
  cleanup: CleanupView;
  recordingId: string;
  variant: 'header' | 'banner';
  // False for a viewer: POST cleanup is 404 for anyone but the owner, so the menu is not offered.
  canRun?: boolean;
};

// W7: the menu that cleans this recording up again in a chosen mode (D9). The header variant is the
// "Light mode ▾" chip; the banner variant is "Clean up" with the default mode, plus the same menu.
export function ModeMenu({ cleanup, recordingId, variant, canRun = true }: ModeMenuProps) {
  const [open, setOpen] = useState(false);
  const { run, busy } = useRunCleanup(recordingId);
  if (!canRun) return null;

  const current = cleanup.mode ?? cleanup.defaultMode;
  const label = cleanup.modes.find((m) => m.id === current)?.label ?? current;

  async function pick(mode: CleanupMode) {
    setOpen(false);
    await run({ mode });
  }

  const menu = open && (
    <div
      role="menu"
      aria-label="Clean-up mode"
      className="panel absolute left-0 z-10 mt-1 grid w-80 max-w-[90vw] p-1 text-left shadow-lg"
    >
      {cleanup.modes.map((m) => (
        <button
          key={m.id}
          type="button"
          role="menuitemradio"
          aria-checked={m.id === current}
          disabled={busy}
          className="grid grid-cols-[16px_1fr] gap-2 rounded-md px-3 py-1.5 text-left text-sm hover:bg-signal-soft"
          onClick={() => void pick(m.id)}
        >
          <span aria-hidden="true">{m.id === current ? '✓' : ''}</span>
          <span>
            <span className="font-semibold">
              {m.label}
              {m.isDefault ? ' · your default' : ''}
            </span>
            <span className="block text-meta text-ink-dim">{m.description}</span>
          </span>
        </button>
      ))}
      <p className="px-3 py-2 text-meta text-ink-muted">
        Picking another mode cleans this recording up again. The raw text isn&apos;t touched. Your
        default is in Settings › Clean-up.
      </p>
    </div>
  );

  if (variant === 'header') {
    return (
      <span className="relative inline-block" data-testid={cleanupTestIds.modeMenu}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          className="btn-ghost"
          onClick={() => setOpen(!open)}
        >
          {label} mode ▾
        </button>
        {menu}
      </span>
    );
  }

  return (
    <span className="relative inline-flex gap-1" data-testid={cleanupTestIds.modeMenu}>
      <button
        type="button"
        className="btn-ghost"
        disabled={busy}
        onClick={() => void run({ mode: cleanup.defaultMode })}
      >
        Clean up
      </button>
      <span className="self-center text-meta text-ink-muted">{label}</span>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Choose a mode"
        className="btn-ghost"
        onClick={() => setOpen(!open)}
      >
        ▾
      </button>
      {menu}
    </span>
  );
}
