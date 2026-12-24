import type { CSSProperties } from 'react';
import { tagShades } from '@scribeworks/core';
import { XIcon } from '../icons';

type Props = {
  name: string;
  colour: string;
  // 'sm' and `active` are the recordings list's (W9).
  size?: 'md' | 'sm';
  active?: boolean;
} & ({ onRemove?: () => void; onClick?: never } | { onClick?: () => void; onRemove?: never });

// A tag: the whole chip is tinted with the colour the person picked. Both shades go on the element as CSS variables and
// index.css picks the light or dark one.
export function TagChip({ name, colour, size = 'md', active = false, onRemove, onClick }: Props) {
  const { light, dark } = tagShades(colour);
  const style = {
    '--tag-bg-l': light.background,
    '--tag-fg-l': light.text,
    '--tag-bd-l': light.border,
    '--tag-bg-d': dark.background,
    '--tag-fg-d': dark.text,
    '--tag-bd-d': dark.border,
  } as CSSProperties;
  const className = `tag-chip ${size === 'sm' ? 'tag-chip-sm' : ''} ${active ? 'tag-chip-on' : ''}`;
  const label = <span className="tag-chip-name">{name}</span>;

  if (onClick) {
    return (
      <button
        type="button"
        className={className}
        style={style}
        title={name}
        aria-pressed={active}
        onClick={onClick}
      >
        {label}
      </button>
    );
  }
  return (
    <span className={className} style={style} title={name}>
      {label}
      {onRemove && (
        <button
          type="button"
          className="tag-chip-remove"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
        >
          <XIcon size={12} strokeWidth={2.4} />
        </button>
      )}
    </span>
  );
}
