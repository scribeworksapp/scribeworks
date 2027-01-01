import { useId, type InputHTMLAttributes } from 'react';

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  // The input's name: the field a 400 names, which is where the form puts the focus.
  name: string;
  hint?: string | null;
  error?: string | null;
  mono?: boolean;
};

// A labelled input with its hint and its error under it.
export function Field({ label, hint, error, mono, className = '', ...input }: Props) {
  const id = useId();
  const described = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].join(' ').trim();
  return (
    <div className={`grid min-w-0 content-start gap-1 ${className}`}>
      <label htmlFor={id} className="font-bold text-ink">
        {label}
      </label>
      <input
        id={id}
        className={`field w-full min-w-0 ${mono ? 'font-mono' : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        autoComplete="off"
        spellCheck={false}
        {...input}
      />
      {hint && (
        <span id={`${id}-hint`} className="text-ink-muted">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} role="alert" className="break-words text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
