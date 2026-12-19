export type ConsentPart = { text: string; bold: boolean };

const TERMS = ['biometric identifier', 'voice print'];
// "What it's for:" and the like: a few words and a colon at the start of the paragraph.
const LEAD_IN = /^[^.:]{1,40}:/;

// Splits a voice profile consent paragraph for the web dialog (W2) and the phone sheet (P2): its lead-in is bold, or, in the opening paragraph, the first mention of each term.
// The words are the signed text and never change here.
export function consentParts(paragraph: string, opening: boolean): ConsentPart[] {
  const leadIn = LEAD_IN.exec(paragraph)?.[0];
  if (leadIn) {
    return [
      { text: leadIn, bold: true },
      { text: paragraph.slice(leadIn.length), bold: false },
    ];
  }
  if (!opening) return [{ text: paragraph, bold: false }];
  const found = TERMS.map((term) => ({ term, at: paragraph.indexOf(term) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at);
  const parts: ConsentPart[] = [];
  let from = 0;
  for (const { term, at } of found) {
    parts.push({ text: paragraph.slice(from, at), bold: false }, { text: term, bold: true });
    from = at + term.length;
  }
  parts.push({ text: paragraph.slice(from), bold: false });
  return parts.filter(({ text }) => text !== '');
}
