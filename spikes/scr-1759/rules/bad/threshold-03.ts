// A planted bad rule for replay.py: the app's join with a threshold of 0.3, so it joins people who are not the same.
import { joinWindows as app, type JoinResult, type JoinWindowsOptions } from '../../../../src/ScribeWorks.Mobile/src/core/speakers/speakerJoin';
import type { WindowResult } from '../../../../src/ScribeWorks.Mobile/src/core/speakers/Diarizer';

export function joinWindows(windows: WindowResult[], options: JoinWindowsOptions): JoinResult {
  return app(windows, { ...options, threshold: 0.3 });
}
