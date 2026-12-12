export type PhoneMaker = 'samsung' | 'google' | 'motorola' | 'nothing' | 'other';

// Text with bold segments, so the screen and the docs render the same steps.
export type GuideText = ReadonlyArray<{ text: string; bold?: boolean }>;

export interface MakerGuide {
  maker: PhoneMaker;
  // The folded row's title under Other phones, for example "Pixel · Quick Tap".
  menuTitle: string;
  // The heading when this guide comes first, for example "Side key, double press".
  cardTitle: string;
  steps: GuideText[];
  footer: string;
}

// The maker from expo-device's manufacturer: trimmed and case-insensitive, anything unknown (or null) is 'other'.
export function phoneMaker(manufacturer: string | null): PhoneMaker {
  const name = manufacturer?.trim().toLowerCase() ?? '';
  if (name === 'samsung') return 'samsung';
  if (name === 'google') return 'google';
  if (name.startsWith('motorola')) return 'motorola';
  if (name === 'nothing') return 'nothing';
  return 'other';
}

// iPhone 15 Pro and 15 Pro Max (iPhone16,1 and iPhone16,2) and every model from iPhone17,x on.
// False for everything else: other 15s, iPads, simulators (arm64, x86_64) and null.
export function hasActionButton(modelId: string | null): boolean {
  const match = /^iPhone(\d+),(\d+)$/.exec(modelId ?? '');
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (major >= 17) return true;
  return major === 16 && (minor === 1 || minor === 2);
}

// Parses `**bold**` markers so the steps below stay readable as plain strings.
function text(source: string): GuideText {
  return source
    .split('**')
    .map((part, index) => (index % 2 === 1 ? { text: part, bold: true } : { text: part }))
    .filter((segment) => segment.text !== '');
}

const footer = 'Then lock the phone and try it.';

const guides: Record<PhoneMaker, MakerGuide> = {
  samsung: {
    maker: 'samsung',
    menuTitle: 'Samsung · Side key',
    cardTitle: 'Side key, double press',
    steps: [
      text('Open **Settings** › **Advanced features** › **Side button**.'),
      text('Turn on **Double press** and pick **Open app**.'),
      text('Pick **Record**.'),
    ],
    // One UI opens a side key app only after the unlock, whatever the app asks for.
    footer:
      'On a locked phone, Samsung asks you to unlock first. The Record tile starts without unlocking.',
  },
  google: {
    maker: 'google',
    menuTitle: 'Pixel · Quick Tap',
    cardTitle: 'Quick Tap, double tap the back',
    steps: [
      text('Open **Settings** › **System** › **Gestures** › **Quick Tap to start actions**.'),
      text('Turn it on and pick **Open app**.'),
      text('Pick **Record**.'),
    ],
    footer,
  },
  motorola: {
    maker: 'motorola',
    menuTitle: 'Motorola · Quick Launch',
    cardTitle: 'Quick Launch, double tap the back',
    steps: [
      text('Open **Settings** › **Gestures** › **Quick Launch**.'),
      text('Turn it on and pick **Open an app**.'),
      text('Pick **Record**.'),
    ],
    footer,
  },
  nothing: {
    maker: 'nothing',
    menuTitle: 'Nothing · Essential Key',
    cardTitle: 'Essential Key',
    steps: [
      text('Open **Settings** › **Essential Key**.'),
      text('Pick **Open an app**.'),
      text('Pick **Record**.'),
    ],
    footer,
  },
  other: {
    maker: 'other',
    menuTitle: 'Other Android phones',
    cardTitle: 'A button or gesture',
    steps: [text('If your phone has a button or gesture that opens an app, pick **Record**.')],
    footer,
  },
};

const foldOrder: PhoneMaker[] = ['samsung', 'google', 'motorola', 'nothing', 'other'];

const firstHeaders: Record<PhoneMaker, string> = {
  samsung: 'ON THIS GALAXY',
  google: 'ON THIS PIXEL',
  motorola: 'ON THIS MOTOROLA',
  nothing: 'ON THIS NOTHING PHONE',
  other: 'ON THIS PHONE',
};

// The maker's own guide first, the rest folded under Other phones in the fixed order, without repeating the first one.
export function androidGuides(maker: PhoneMaker): {
  firstHeader: string;
  first: MakerGuide;
  others: MakerGuide[];
} {
  return {
    firstHeader: firstHeaders[maker],
    first: guides[maker],
    others: foldOrder.filter((m) => m !== maker).map((m) => guides[m]),
  };
}

export const iphoneGuide: {
  actionButton: { cardTitle: string; steps: GuideText[]; footer: GuideText };
  noActionButton: string;
  backTap: { steps: GuideText[]; note: string };
} = {
  actionButton: {
    cardTitle: 'Above the volume buttons',
    steps: [
      text('Open **Settings** › **Action button**.'),
      text('Swipe to **Controls** and tap **Choose a Control**.'),
      text('Pick **ScribeWorks · Record**.'),
    ],
    footer: text('Or swipe to **Shortcut** and pick **Start a recording in ScribeWorks**.'),
  },
  noActionButton: 'This iPhone has no Action button. Back Tap works on any iPhone.',
  backTap: {
    steps: [
      text('Open **Settings** › **Accessibility** › **Touch** › **Back Tap**.'),
      text('Pick **Double Tap**, then **Start a recording in ScribeWorks**.'),
    ],
    note: "We haven't checked Back Tap on a locked iPhone yet. It may ask for Face ID first.",
  },
};
