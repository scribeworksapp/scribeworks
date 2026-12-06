import type { ReactNode } from 'react';
import type { CleanupView } from '../../../api/cleanupTypes';
import { BannerAction } from './BannerAction';
import { cleanupTestIds } from './testIds';

export type CleanupBannerProps = {
  cleanup: CleanupView;
  recordingId: string;
  isAdmin: boolean;
  // The rendered ModeMenu (variant 'banner'), for the banners that offer to clean up.
  modeMenu: ReactNode;
  onShowChanges: () => void;
  // Viewers cannot start clean-up (the server answers 404), so they see the text without its action.
  viewer?: boolean;
  // Called with the view the server answers a started clean-up with.
  onStarted?: (view: CleanupView) => void;
};

const SEE_CHANGES = 'See them in Changes.';

export function CleanupBanner({
  cleanup,
  recordingId,
  isAdmin,
  modeMenu,
  onShowChanges,
  viewer = false,
  onStarted,
}: CleanupBannerProps) {
  const banner = cleanup.banner;
  if (!banner) return null;

  const link = banner.kind === 'keptRaw' && banner.text.endsWith(SEE_CHANGES);
  const lead = link ? banner.text.slice(0, -SEE_CHANGES.length) : banner.text;
  const tone = banner.kind === 'failed' ? 'bg-danger-soft' : 'bg-signal-soft';

  return (
    <div
      data-testid={cleanupTestIds.banner}
      data-kind={banner.kind}
      role={banner.kind === 'failed' ? 'alert' : 'status'}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-ink-muted ${tone}`}
    >
      <p>
        <b className="text-ink">{banner.title}</b> {lead}
        {link && (
          <button type="button" className="text-signal-text underline" onClick={onShowChanges}>
            {SEE_CHANGES}
          </button>
        )}
      </p>
      {banner.action && !viewer && (
        <BannerAction
          action={banner.action}
          recordingId={recordingId}
          isAdmin={isAdmin}
          modeMenu={modeMenu}
          onStarted={onStarted}
        />
      )}
    </div>
  );
}
