import { describe, expect, it } from 'vitest';
import { coreSequence, shouldOpenWizard } from './sequence';
import { emptySetupState } from './setupStore';
import type { SetupFacts } from './types';

const facts: SetupFacts = {
  isAdmin: false,
  platform: 'android',
  modelReady: true,
  modelFailed: false,
  modelMissing: false,
  micAllowed: true,
  languageSet: true,
  adminSteps: null,
};

describe('sequence', () => {
  it('CoreSequenceAddsAdminStepsOnlyWhenTold', () => {
    expect(coreSequence(facts)).toEqual([
      'welcome',
      'languages',
      'speech-model',
      'permissions',
      'upload',
      'done',
    ]);
    expect(coreSequence({ ...facts, isAdmin: true })).toEqual([
      'welcome',
      'languages',
      'speech-model',
      'permissions',
      'upload',
      'done',
    ]);
    expect(
      coreSequence({ ...facts, isAdmin: true, adminSteps: { aiProvider: true, whoCanJoin: true } }),
    ).toEqual([
      'welcome',
      'languages',
      'speech-model',
      'permissions',
      'upload',
      'ai-provider',
      'who-can-join',
      'done',
    ]);
    expect(coreSequence({ ...facts, adminSteps: { aiProvider: false, whoCanJoin: true } })).toEqual(
      ['welcome', 'languages', 'speech-model', 'permissions', 'upload', 'who-can-join', 'done'],
    );
    expect(coreSequence({ ...facts, adminSteps: { aiProvider: true, whoCanJoin: false } })).toEqual(
      ['welcome', 'languages', 'speech-model', 'permissions', 'upload', 'ai-provider', 'done'],
    );
  });

  it('AMemberRunsSixStepsAndAnAdminEight', () => {
    expect(coreSequence(facts)).toHaveLength(6);
    const admin = { ...facts, isAdmin: true, adminSteps: { aiProvider: true, whoCanJoin: true } };
    expect(coreSequence(admin)).toHaveLength(8);
    const sequence = coreSequence(facts);
    expect(sequence.indexOf('speech-model')).toBe(sequence.indexOf('languages') + 1);
  });

  it('WizardOpensOnlyWhenSignedInAndNotSeen', () => {
    expect(shouldOpenWizard(emptySetupState, true)).toBe(true);
    expect(shouldOpenWizard(emptySetupState, false)).toBe(false);
    expect(shouldOpenWizard({ ...emptySetupState, seen: true }, true)).toBe(false);
    expect(shouldOpenWizard({ ...emptySetupState, seen: true }, false)).toBe(false);
  });
});
