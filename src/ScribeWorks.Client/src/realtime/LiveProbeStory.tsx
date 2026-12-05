import { useState } from 'react';
import { LiveStoryHost } from '../test-support/liveInStory';
import { useLiveEvent, useLiveState } from './hooks';

// Shows the live state and the last event's type, to prove LiveStoryHost and the live.ts helpers in a real browser.
export function LiveProbeStory() {
  return (
    <LiveStoryHost>
      <LiveProbe />
    </LiveStoryHost>
  );
}

function LiveProbe() {
  const state = useLiveState();
  const [last, setLast] = useState('none');
  useLiveEvent((e) => setLast(e.type));
  return (
    <dl>
      <dt>State</dt>
      <dd data-testid="live-state">{state}</dd>
      <dt>Last event</dt>
      <dd data-testid="last-event">{last}</dd>
    </dl>
  );
}
