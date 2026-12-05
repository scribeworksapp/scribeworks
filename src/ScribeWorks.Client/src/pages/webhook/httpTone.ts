// Green for a 2xx answer, red for any other answer or a timeout; a lone dash (nothing was sent) stays plain.
export const httpTone = (label: string) =>
  /^2\d\d$/.test(label.split(' ')[0])
    ? 'text-ok'
    : label.length <= 1
      ? 'text-ink'
      : 'font-bold text-danger';
