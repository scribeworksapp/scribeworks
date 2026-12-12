import type { Scenario } from '../scenario';
import { scenarios as voice } from '../scr14/voice';

// The mock-up frames P14 and P14b (SCR-1133): the same screens as the SCR-14 scenarios, on the nav bar the mock-ups draw.
export const names = ['p14-voice-profile-scr1133', 'p14b-reading-a-part-scr1133'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p14-voice-profile-scr1133': voice['scr14-p5-voice-profile-made'],
  'p14b-reading-a-part-scr1133': voice['scr14-p3-read-part-2'],
};
