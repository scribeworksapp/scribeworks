// The server removes a line whose text has no letter or digit (D25). The editor's "Remove line" button and the toast's
// "Line removed." both follow this one rule.
export const removesLine = (text: string): boolean => !/[\p{L}\p{Nd}]/u.test(text);
