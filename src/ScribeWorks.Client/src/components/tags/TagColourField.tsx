import { SUGGESTED_TAG_COLOURS, randomTagColour } from '@scribeworks/core';
import { CheckIcon, RotateIcon } from '../icons';
import { TagChip } from './TagChip';

type Props = {
  // The last colour that worked: the sample, the picker and the swatches follow it.
  colour: string;
  // What is typed in the code box. It differs from `colour` while the code isn't right.
  code: string;
  // Shown under the field.
  error: string | null;
  name: string;
  onPick: (colour: string) => void;
  onCode: (code: string) => void;
  onCodeBlur: () => void;
};

// The colour of a tag: the native picker, a code box, an arrows button for another colour, and eight suggestions.
export function TagColourField({ colour, code, error, name, onPick, onCode, onCodeBlur }: Props) {
  return (
    <div
      role="group"
      aria-labelledby="tag-colour-label"
      className="grid gap-2 text-meta font-semibold text-ink"
    >
      <span id="tag-colour-label">Colour</span>
      <div className="flex items-center gap-2">
        <label
          className="relative size-9 flex-none cursor-pointer rounded-panel border border-edge-strong focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-signal"
          style={{ background: colour }}
          title="Pick any colour"
        >
          <input
            type="color"
            value={colour}
            aria-label="Pick any colour"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            onChange={(e) => onPick(e.target.value.toLowerCase())}
          />
        </label>
        <input
          className={`field w-[104px] font-mono font-normal ${error ? 'border-danger' : ''}`}
          value={code}
          maxLength={7}
          spellCheck={false}
          aria-label="Colour code"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'tag-colour-error' : undefined}
          onChange={(e) => onCode(e.target.value)}
          onBlur={onCodeBlur}
        />
        <button
          type="button"
          className="btn-ghost size-9 !p-0"
          aria-label="Try another colour"
          title="Try another colour"
          onClick={() => onPick(randomTagColour())}
        >
          <RotateIcon size={15} />
        </button>
        <span className="ml-auto min-w-0">
          <TagChip name={name.trim() === '' ? 'Tag' : name.trim()} colour={colour} />
        </span>
      </div>
      {error && (
        <span id="tag-colour-error" role="alert" className="text-meta font-normal text-danger">
          {error}
        </span>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Suggested colours">
        {SUGGESTED_TAG_COLOURS.map(({ hex, name: colourName }) => (
          <button
            key={hex}
            type="button"
            className="tag-colour-swatch"
            style={{ background: hex }}
            title={colourName}
            aria-label={`${colourName}, ${hex}`}
            aria-pressed={colour === hex}
            onClick={() => onPick(hex)}
          >
            <CheckIcon size={14} strokeWidth={3} />
          </button>
        ))}
      </div>
    </div>
  );
}
