import { useState } from 'react';

export type SectionDraft = { key: number; heading: string; instruction: string };

let nextKey = 1;
export const newSectionKey = () => nextKey++;

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

// The template's sections: rename, reorder (buttons or drag), remove and add. Each becomes a "##" heading.
export function SectionList({
  sections,
  readOnly,
  onChange,
}: {
  sections: SectionDraft[];
  readOnly: boolean;
  onChange: (sections: SectionDraft[]) => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const patch = (index: number, change: Partial<SectionDraft>) =>
    onChange(sections.map((s, i) => (i === index ? { ...s, ...change } : s)));

  return (
    <div className="grid gap-2">
      {sections.length > 0 && (
        <ol aria-label="Sections" className="panel grid divide-y divide-edge">
          {sections.map((section, index) => (
            <li
              key={section.key}
              data-testid="section-row"
              className="flex flex-wrap items-center gap-2 p-2"
              draggable={!readOnly}
              onDragStart={() => setDragging(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragging !== null) onChange(move(sections, dragging, index));
                setDragging(null);
              }}
              onDragEnd={() => setDragging(null)}
            >
              <span aria-hidden className="cursor-grab select-none text-ink-faint">
                ⋮⋮
              </span>
              <input
                className="field w-44"
                aria-label={`Section ${index + 1} heading`}
                value={section.heading}
                readOnly={readOnly}
                onChange={(e) => patch(index, { heading: e.target.value })}
              />
              <input
                className="field min-w-48 flex-1"
                aria-label={`Section ${index + 1} instruction`}
                value={section.instruction}
                readOnly={readOnly}
                onChange={(e) => patch(index, { instruction: e.target.value })}
              />
              {!readOnly && (
                <span className="flex gap-1">
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Move ${section.heading || `section ${index + 1}`} up`}
                    disabled={index === 0}
                    onClick={() => onChange(move(sections, index, index - 1))}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Move ${section.heading || `section ${index + 1}`} down`}
                    disabled={index === sections.length - 1}
                    onClick={() => onChange(move(sections, index, index + 1))}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Remove ${section.heading || `section ${index + 1}`}`}
                    onClick={() => onChange(sections.filter((_, i) => i !== index))}
                  >
                    ×
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      {!readOnly && (
        <button
          type="button"
          className="justify-self-start font-bold text-signal-text hover:underline"
          onClick={() =>
            onChange([...sections, { key: newSectionKey(), heading: '', instruction: '' }])
          }
        >
          + Add section
        </button>
      )}
      <p className="text-meta text-ink-muted">
        Each section becomes a ## heading with times, so Copy, Edit and time links work for every
        template.
      </p>
    </div>
  );
}
