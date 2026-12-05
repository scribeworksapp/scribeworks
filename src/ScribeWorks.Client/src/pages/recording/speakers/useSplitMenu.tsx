import { useState, type ReactNode } from 'react';
import type { TranscriptSegment } from '../../../api/recordingsTypes';
import { testIds } from './testIds';
import { useLineGestures, type LineHandlers, type OpenVia } from './useLineGestures';

// lineProps(segment) goes on each line's text element; menu is rendered once.
export function useSplitMenu(): {
  lineProps: (segment: TranscriptSegment) => LineHandlers;
  menu: ReactNode;
} {
  const [opened, setOpened] = useState<{ segment: TranscriptSegment; via: OpenVia } | null>(null);
  const lineProps = useLineGestures((segment, via) => setOpened({ segment, via }));
  // TODO: the split menu and the word picker. This only shows which line was asked about and how.
  const menu = opened && (
    <div data-testid={testIds.splitMenu} data-index={opened.segment.index} data-via={opened.via} />
  );
  return { lineProps, menu };
}
