// A new recording is named "<Source> · <date time>" (for example "Plaud · 28 Nov 14:05").
const DEFAULT_TITLE = /^[^·]+ · \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2}$/;

export function isDefaultTitle(title: string): boolean {
  return DEFAULT_TITLE.test(title);
}
