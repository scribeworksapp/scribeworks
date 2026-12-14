import type { AddTermResult, AffectedView, PhoneVocabularyView, TermRowView } from './types';

// TODO: turn values this build doesn't know into 'unknown', in each of these
export function readPhoneVocabulary(reply: PhoneVocabularyView): PhoneVocabularyView {
  return reply;
}

export function readAddTermResult(reply: AddTermResult): AddTermResult {
  return reply;
}

export function readTermRow(reply: TermRowView): TermRowView {
  return reply;
}

export function readAffected(reply: AffectedView): AffectedView {
  return reply;
}
