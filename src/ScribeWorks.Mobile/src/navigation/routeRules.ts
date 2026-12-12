// The four transition rules (SCR-1133, "Transitions"), one entry per route file in app/. The root layout builds every
// Stack.Screen's options from this table, so a route's motion is set in one place and never left to a platform default.
//   drill-in: the platform push, with the native back button and swipe back.
//   task:     slides up as a modal, closed with a ✕ (record, sign in, connect a recorder, a shared file, a voice read).
//   tab-root: the tab navigator; its tabs fade (150 ms).
//   handoff:  a route that only passes the person on (sign-in callbacks); it draws nothing, so it has no header.
// The fourth rule, the sheet, is the shared BottomSheet and is not a route.
export type RouteKind = 'drill-in' | 'task' | 'tab-root' | 'handoff';

export interface RouteRule {
  kind: RouteKind;
  title: string;
  // The screen docks a bar to the bottom (the mini-player) and pads it by the navigation bar's height itself, so the
  // bar's colour runs to the screen's edge. Every other stack route is padded by the stack.
  docksBottom?: true;
}

// Keyed by the route's file path under app/, without the extension, as Stack.Screen names it.
export const routeRules = {
  '(tabs)': { kind: 'tab-root', title: 'Recordings' },
  'sign-in': { kind: 'task', title: 'Sign in' },
  'signed-in': { kind: 'handoff', title: 'Signed in' },
  'entra-signed-in': { kind: 'handoff', title: 'Signed in' },
  record: { kind: 'task', title: 'New recording' },
  setup: { kind: 'task', title: 'Set up' },
  shared: { kind: 'task', title: 'Shared file' },
  'plaud/connect': { kind: 'task', title: 'Connect a recorder' },
  'voice-profile-read': { kind: 'task', title: 'Voice profile' },
  vocabulary: { kind: 'drill-in', title: 'Vocabulary' },
  'voice-profile': { kind: 'drill-in', title: 'Voice profile' },
  'recording/[id]': { kind: 'drill-in', title: 'Recording', docksBottom: true },
  'plaud/[id]': { kind: 'drill-in', title: 'Recorder' },
  'shared-recording/[id]': { kind: 'drill-in', title: 'Shared recording', docksBottom: true },
  'buttons-and-shortcuts': { kind: 'drill-in', title: 'Buttons and shortcuts' },
  'settings/[group]': { kind: 'drill-in', title: 'Settings' },
  'lock-screen-start': { kind: 'drill-in', title: 'Lock screen start' },
} as const satisfies Record<string, RouteRule>;

export type RouteName = keyof typeof routeRules;

export const routeNames = Object.keys(routeRules) as RouteName[];

export type StackAnimation = 'default' | 'fade' | 'slide_from_bottom';

// The animation a route kind uses; with Reduce Motion on every push and slide becomes a fade.
export function animationFor(kind: RouteKind, reduceMotion: boolean): StackAnimation {
  if (reduceMotion) return 'fade';
  return kind === 'task' ? 'slide_from_bottom' : 'default';
}
