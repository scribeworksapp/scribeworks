import { describe, expect, it } from 'vitest';
import {
  androidGuides,
  hasActionButton,
  iphoneGuide,
  phoneMaker,
  type GuideText,
  type PhoneMaker,
} from './phoneShortcuts';

// Expected segments, written out from the brief's C4 text: `**x**` is a bold segment.
function seg(source: string): GuideText {
  const out: { text: string; bold?: boolean }[] = [];
  source.split('**').forEach((part, i) => {
    if (part === '') return;
    out.push(i % 2 === 1 ? { text: part, bold: true } : { text: part });
  });
  return out;
}

const footer = 'Then lock the phone and try it.';
const samsungFooter =
  'On a locked phone, Samsung asks you to unlock first. The Record tile starts without unlocking.';
const expected = {
  samsung: {
    menuTitle: 'Samsung · Side key',
    cardTitle: 'Side key, double press',
    steps: [
      'Open **Settings** › **Advanced features** › **Side button**.',
      'Turn on **Double press** and pick **Open app**.',
      'Pick **Record**.',
    ],
  },
  google: {
    menuTitle: 'Pixel · Quick Tap',
    cardTitle: 'Quick Tap, double tap the back',
    steps: [
      'Open **Settings** › **System** › **Gestures** › **Quick Tap to start actions**.',
      'Turn it on and pick **Open app**.',
      'Pick **Record**.',
    ],
  },
  motorola: {
    menuTitle: 'Motorola · Quick Launch',
    cardTitle: 'Quick Launch, double tap the back',
    steps: [
      'Open **Settings** › **Gestures** › **Quick Launch**.',
      'Turn it on and pick **Open an app**.',
      'Pick **Record**.',
    ],
  },
  nothing: {
    menuTitle: 'Nothing · Essential Key',
    cardTitle: 'Essential Key',
    steps: ['Open **Settings** › **Essential Key**.', 'Pick **Open an app**.', 'Pick **Record**.'],
  },
  other: {
    menuTitle: 'Other Android phones',
    cardTitle: 'A button or gesture',
    steps: ['If your phone has a button or gesture that opens an app, pick **Record**.'],
  },
} as const satisfies Record<
  PhoneMaker,
  { menuTitle: string; cardTitle: string; steps: readonly string[] }
>;

const order: PhoneMaker[] = ['samsung', 'google', 'motorola', 'nothing', 'other'];
const headers: Record<PhoneMaker, string> = {
  samsung: 'ON THIS GALAXY',
  google: 'ON THIS PIXEL',
  motorola: 'ON THIS MOTOROLA',
  nothing: 'ON THIS NOTHING PHONE',
  other: 'ON THIS PHONE',
};

const titles = (guides: { menuTitle: string }[]) => guides.map((g) => g.menuTitle);

describe('phoneShortcuts', () => {
  it('phoneMaker_KnownAndUnknownNames_MapToMakers', () => {
    expect(phoneMaker('Samsung')).toBe('samsung');
    expect(phoneMaker(' samsung ')).toBe('samsung');
    expect(phoneMaker('Google')).toBe('google');
    expect(phoneMaker('motorola')).toBe('motorola');
    expect(phoneMaker('Motorola Mobility')).toBe('motorola');
    expect(phoneMaker('Nothing')).toBe('nothing');
    expect(phoneMaker('Xiaomi')).toBe('other');
    expect(phoneMaker(null)).toBe('other');
  });

  it('hasActionButton_ModelIds_MatchThe15ProAndLater', () => {
    for (const id of ['iPhone16,1', 'iPhone16,2', 'iPhone17,5', 'iPhone18,1']) {
      expect(hasActionButton(id), id).toBe(true);
    }
    for (const id of ['iPhone15,4', 'iPhone16,3', 'iPad16,3', 'arm64', null]) {
      expect(hasActionButton(id), String(id)).toBe(false);
    }
  });

  it('androidGuides_Samsung_PutsTheSideKeyFirstAndFoldsTheRest', () => {
    const { firstHeader, first, others } = androidGuides('samsung');
    expect(firstHeader).toBe('ON THIS GALAXY');
    expect(first.cardTitle).toBe('Side key, double press');
    expect(first.steps).toHaveLength(3);
    expect(first.steps[0]).toEqual([
      { text: 'Open ' },
      { text: 'Settings', bold: true },
      { text: ' › ' },
      { text: 'Advanced features', bold: true },
      { text: ' › ' },
      { text: 'Side button', bold: true },
      { text: '.' },
    ]);
    expect(titles(others)).toEqual([
      'Pixel · Quick Tap',
      'Motorola · Quick Launch',
      'Nothing · Essential Key',
      'Other Android phones',
    ]);
  });

  it.each([
    ['google', 'ON THIS PIXEL', 'Quick Tap, double tap the back', 'Samsung · Side key'],
    ['motorola', 'ON THIS MOTOROLA', 'Quick Launch, double tap the back', 'Samsung · Side key'],
    ['nothing', 'ON THIS NOTHING PHONE', 'Essential Key', 'Samsung · Side key'],
  ] as const)(
    'androidGuides_%s_PutsItsGuideFirstAndFoldsSamsung',
    (maker, header, card, folded) => {
      const { firstHeader, first, others } = androidGuides(maker);
      expect(firstHeader).toBe(header);
      expect(first.cardTitle).toBe(card);
      expect(first.footer).toBe('Then lock the phone and try it.');
      expect(titles(others)[0]).toBe(folded);
      expect(others).toHaveLength(4);
      expect(others.map((g) => g.maker)).not.toContain(maker);
      expect(titles(others).at(-1)).toBe('Other Android phones');
    },
  );

  it('androidGuides_Other_PutsTheGenericStepsFirstWithoutRepeatingThem', () => {
    const { firstHeader, first, others } = androidGuides('other');
    expect(firstHeader).toBe('ON THIS PHONE');
    expect(first.cardTitle).toBe('A button or gesture');
    expect(first.steps).toHaveLength(1);
    expect(titles(others)).toEqual([
      'Samsung · Side key',
      'Pixel · Quick Tap',
      'Motorola · Quick Launch',
      'Nothing · Essential Key',
    ]);
  });

  it('iphoneGuide_HoldsTheActionButtonAndBackTapText', () => {
    expect(iphoneGuide.actionButton.cardTitle).toBe('Above the volume buttons');
    expect(iphoneGuide.actionButton.steps).toHaveLength(3);
    expect(iphoneGuide.actionButton.footer).toEqual([
      { text: 'Or swipe to ' },
      { text: 'Shortcut', bold: true },
      { text: ' and pick ' },
      { text: 'Start a recording in ScribeWorks', bold: true },
      { text: '.' },
    ]);
    expect(iphoneGuide.noActionButton).toBe(
      'This iPhone has no Action button. Back Tap works on any iPhone.',
    );
    expect(iphoneGuide.backTap.steps).toHaveLength(2);
    expect(iphoneGuide.backTap.note).toBe(
      "We haven't checked Back Tap on a locked iPhone yet. It may ask for Face ID first.",
    );
  });

  it.each(order)('androidGuides_%s_HasTheExactFoldOrderAndHeader', (maker) => {
    const { firstHeader, first, others } = androidGuides(maker);
    expect(firstHeader).toBe(headers[maker]);
    expect(first.menuTitle).toBe(expected[maker].menuTitle);
    expect(others.map((g) => g.menuTitle)).toEqual(
      order.filter((m) => m !== maker).map((m) => expected[m].menuTitle),
    );
  });

  it.each(order)('androidGuides_%s_GuideTextMatchesTheBrief', (maker) => {
    const { first, others } = androidGuides(maker);
    for (const guide of [first, ...others]) {
      const want = expected[guide.maker];
      expect(guide.menuTitle).toBe(want.menuTitle);
      expect(guide.cardTitle).toBe(want.cardTitle);
      expect(guide.footer).toBe(guide.maker === 'samsung' ? samsungFooter : footer);
      expect(guide.steps).toEqual(want.steps.map(seg));
    }
  });

  it('iphoneGuide_TextMatchesTheBrief', () => {
    expect(iphoneGuide.actionButton.cardTitle).toBe('Above the volume buttons');
    expect(iphoneGuide.actionButton.steps).toEqual([
      seg('Open **Settings** › **Action button**.'),
      seg('Swipe to **Controls** and tap **Choose a Control**.'),
      seg('Pick **ScribeWorks · Record**.'),
    ]);
    expect(iphoneGuide.actionButton.footer).toEqual(
      seg('Or swipe to **Shortcut** and pick **Start a recording in ScribeWorks**.'),
    );
    expect(iphoneGuide.noActionButton).toBe(
      'This iPhone has no Action button. Back Tap works on any iPhone.',
    );
    expect(iphoneGuide.backTap.steps).toEqual([
      seg('Open **Settings** › **Accessibility** › **Touch** › **Back Tap**.'),
      seg('Pick **Double Tap**, then **Start a recording in ScribeWorks**.'),
    ]);
    expect(iphoneGuide.backTap.note).toBe(
      "We haven't checked Back Tap on a locked iPhone yet. It may ask for Face ID first.",
    );
  });
});
