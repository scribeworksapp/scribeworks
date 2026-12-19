import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { consentParts } from './consentParts';

const { paragraphs } = (
  JSON.parse(
    readFileSync(
      join(process.cwd(), '../contracts/voice-profiles/voice-profile-page-none.json'),
      'utf8',
    ),
  ) as { consent: { paragraphs: string[] } }
).consent;
const bold = (paragraph: string, opening: boolean) =>
  consentParts(paragraph, opening)
    .filter((part) => part.bold)
    .map((part) => part.text);

test('consentParts: the words never change', () => {
  for (const [index, paragraph] of paragraphs.entries()) {
    const text = consentParts(paragraph, index === 0)
      .map((part) => part.text)
      .join('');
    expect(text).toBe(paragraph);
  }
});

test('consentParts: the opening terms and the lead-ins are bold', () => {
  expect(paragraphs.map((paragraph, index) => bold(paragraph, index === 0))).toEqual([
    ['voice print', 'biometric identifier'],
    ["What it's for:"],
    ["Where it's kept:"],
    ['How long:'],
    ['How to delete it:'],
  ]);
});

test('consentParts: a paragraph with neither stays plain', () => {
  expect(consentParts('Nothing to mark here.', false)).toEqual([
    { text: 'Nothing to mark here.', bold: false },
  ]);
});

const shared = (
  JSON.parse(
    readFileSync(
      join(process.cwd(), '../contracts/voice-profiles/voice-profile-page-ready-shared-own.json'),
      'utf8',
    ),
  ) as { shared: { consent: { intro: string; createIntro: string; paragraphs: string[] } } }
).shared.consent;

test('consentParts: the shared paragraphs and their intros read whole, with their lead-ins bold', () => {
  for (const [index, paragraph] of [
    shared.intro,
    shared.createIntro,
    ...shared.paragraphs,
  ].entries()) {
    const text = consentParts(paragraph, index < 2)
      .map((part) => part.text)
      .join('');
    expect(text).toBe(paragraph);
  }
  expect(shared.paragraphs.map((paragraph) => bold(paragraph, false))).toEqual([
    ["What it's for:"],
    ['Who will know:'],
    ['Whose recordings:'],
    ["Where it's kept:"],
    ['Changing your mind:'],
  ]);
  expect(bold(shared.intro, true)).toEqual(['voice print', 'biometric identifier']);
  expect(bold(shared.createIntro, true)).toEqual(['voice print', 'biometric identifier']);
});
