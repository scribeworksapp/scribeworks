import type { ReactNode } from 'react';
import type { SharedConsentBlock } from '../../../api/voiceProfileTypes';
import { ConsentLinks } from './ConsentLinks';
import { ConsentParagraph } from './ConsentParagraph';
import { ConsentTick } from './ConsentTick';

export type SharedConsentBodyProps = {
  block: SharedConsentBlock;
  // The words that open it: the block's intro (W6) or createIntro (W5).
  intro: string;
  agreed: boolean;
  livesOutside: boolean;
  onAgreed: (agreed: boolean) => void;
  onLivesOutside: (livesOutside: boolean) => void;
  // Ticks that come before the shared ones (W5's "making and keeping my voice print").
  leadTicks?: ReactNode;
};

// What W5 (Everyone's recordings) and W6 both show: the words, the links, the ticks and the help line.
// Shared so the two dialogs can't drift apart.
export function SharedConsentBody({
  block,
  intro,
  agreed,
  livesOutside,
  onAgreed,
  onLivesOutside,
  leadTicks,
}: SharedConsentBodyProps) {
  return (
    <>
      <div className="grid gap-2 text-meta text-ink-dim">
        <ConsentParagraph text={intro} opening />
        {block.paragraphs.map((p) => (
          <ConsentParagraph key={p} text={p} opening={false} />
        ))}
        <ConsentLinks lawUrl={block.lawUrl} policyUrl={block.policyUrl} />
      </div>
      {leadTicks}
      <ConsentTick label={block.tickLabel} checked={agreed} onChange={onAgreed} />
      <ConsentTick
        label={block.residenceLabel}
        checked={livesOutside}
        onChange={onLivesOutside}
        help={block.residenceHelp}
      />
    </>
  );
}
