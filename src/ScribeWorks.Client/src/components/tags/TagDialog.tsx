import { useState, type FormEvent } from 'react';
import { parseTagColour } from '@scribeworks/core';
import { ApiError } from '../../api/client';
import type { TagInput } from '../../api/tagsTypes';
import { Dialog } from '../Dialog';
import { TagColourField } from './TagColourField';

const NAME_MAX = 40;
const DESCRIPTION_MAX = 200;
// A machine code (lower-case words joined by underscores), as opposed to a sentence.
const CODE_ONLY = /^[a-z0-9]+(_[a-z0-9]+)+$/;
const BAD_CODE = 'Use # and six characters, such as #1d76db.';

type Field = 'name' | 'description' | 'colour';
const FIELDS: readonly string[] = ['name', 'description', 'colour'];

type Props = {
  mode: 'add' | 'edit';
  initial: TagInput;
  // The line above the buttons (W2b, W7).
  note?: string;
  // Rejects with the API's ApiError: one that names a field shows under that field, any other error above the buttons.
  onSave: (input: TagInput) => Promise<void>;
  onClose: () => void;
};

// Add a tag, or edit one. In edit mode the heading keeps the name the tag had when the dialog opened.
export function TagDialog({ mode, initial, note, onSave, onClose }: Props) {
  const [openedAs] = useState(initial.name);
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [colour, setColour] = useState(initial.colour);
  const [code, setCode] = useState(initial.colour);
  const [codeChecked, setCodeChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ field: Field | null; message: string } | null>(null);

  const codeIsRight = parseTagColour(code) !== null;
  const localColourError = codeChecked && !codeIsRight ? BAD_CODE : null;
  const colourError = localColourError ?? (problem?.field === 'colour' ? problem.message : null);
  // A new tag whose name is already filled in (W7) opens with the cursor where the person still has to type.
  const descriptionFirst = mode === 'add' && initial.name.trim() !== '';

  const clearProblem = (field: Field) =>
    setProblem((current) => (current?.field === field ? null : current));

  function pick(next: string) {
    clearProblem('colour');
    setColour(next);
    setCode(next);
    setCodeChecked(false);
  }

  function typeCode(text: string) {
    clearProblem('colour');
    setCode(text);
    const parsed = parseTagColour(text);
    if (parsed) {
      setColour(parsed);
      setCodeChecked(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!codeIsRight) {
      setCodeChecked(true);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await onSave({ name: name.trim(), description: description.trim(), colour });
    } catch (error) {
      if (error instanceof ApiError && error.field && FIELDS.includes(error.field)) {
        setProblem({ field: error.field as Field, message: error.message });
      } else {
        // The server's sentence when it sent one; a bare code such as transcript_busy is not a sentence, so it never shows.
        setProblem({
          field: null,
          message:
            error instanceof ApiError && !CODE_ONLY.test(error.message)
              ? error.message
              : 'Could not save that tag.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  const fieldError = (field: 'name' | 'description') =>
    problem?.field === field ? (
      <span id={`tag-${field}-error`} role="alert" className="text-meta font-normal text-danger">
        {problem.message}
      </span>
    ) : null;
  const invalid = (field: Field) => (problem?.field === field ? true : undefined);

  return (
    <Dialog title={mode === 'add' ? 'Add a tag' : `Edit ${openedAs}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="grid gap-3.5" noValidate>
        <label className="grid gap-1 text-meta font-semibold text-ink">
          Name
          <input
            className="field font-normal"
            data-autofocus={descriptionFirst ? undefined : ''}
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => {
              setName(e.target.value);
              clearProblem('name');
            }}
            aria-invalid={invalid('name')}
            aria-describedby={invalid('name') && 'tag-name-error'}
          />
          {fieldError('name')}
        </label>
        <TagColourField
          colour={colour}
          code={code}
          error={colourError}
          name={name}
          onPick={pick}
          onCode={typeCode}
          onCodeBlur={() => setCodeChecked(true)}
        />
        <label className="grid gap-1 text-meta font-semibold text-ink">
          When does it apply?
          <textarea
            className="field min-h-[78px] font-normal"
            data-autofocus={descriptionFirst ? '' : undefined}
            rows={3}
            value={description}
            maxLength={DESCRIPTION_MAX}
            onChange={(e) => {
              setDescription(e.target.value);
              clearProblem('description');
            }}
            aria-invalid={invalid('description')}
            aria-describedby={
              invalid('description') ? 'tag-description-error' : 'tag-description-help'
            }
          />
          <span className="flex justify-between gap-3 font-normal text-ink-muted">
            <span id="tag-description-help" className="text-meta">
              The model reads this when it writes a summary. Leave it empty to add the tag only by
              hand.
            </span>
            <span className="whitespace-nowrap text-meta">
              {description.length} of {DESCRIPTION_MAX}
            </span>
          </span>
          {fieldError('description')}
        </label>
        {note && <p className="text-meta text-ink-muted">{note}</p>}
        {problem?.field === null && (
          <p role="alert" className="text-meta text-danger">
            {problem.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-signal" disabled={busy}>
            {mode === 'add' ? 'Add tag' : 'Save tag'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
