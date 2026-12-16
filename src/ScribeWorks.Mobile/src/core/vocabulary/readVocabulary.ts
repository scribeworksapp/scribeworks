import { known } from '../compat/known';
import {
  termFlags,
  vocabularyLists,
  type AddTermResult,
  type AffectedView,
  type PhoneVocabularyView,
  type TermRowView,
} from './types';

// Each reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readPhoneVocabulary(reply: PhoneVocabularyView): PhoneVocabularyView {
  return {
    ...reply,
    rows: reply.rows.map((row) => ({ ...row, list: known(vocabularyLists, row.list) })),
  };
}

export function readAddTermResult(reply: AddTermResult): AddTermResult {
  return { ...reply, term: readTermRow(reply.term) };
}

// A flag this build doesn't know reads as 'unknown', which nothing shows: the row says nothing it can't back.
export function readTermRow(reply: TermRowView): TermRowView {
  return { ...reply, flags: reply.flags.map((flag) => known(termFlags, flag)) };
}

export function readAffected(reply: AffectedView): AffectedView {
  return reply;
}
