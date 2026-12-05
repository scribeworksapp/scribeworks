// A 2xx answer: the one place that decides what counts as success.
export const isSuccess = (label: string) => /^2\d\d$/.test(label.split(' ')[0]);

// Green for a 2xx answer, red for any other answer or a timeout; a lone dash (nothing was sent) stays plain.
export const httpTone = (label: string) =>
  isSuccess(label) ? 'text-ok' : label.length <= 1 ? 'text-ink' : 'font-bold text-danger';
