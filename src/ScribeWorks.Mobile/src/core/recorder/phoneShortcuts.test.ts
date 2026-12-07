import { describe, expect, it } from 'vitest';
import { androidGuides, hasActionButton, iphoneGuide, phoneMaker } from './phoneShortcuts';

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
});
