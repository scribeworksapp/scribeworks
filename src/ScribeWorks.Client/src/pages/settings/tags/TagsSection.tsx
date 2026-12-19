import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { leastUsedTagColour } from '@scribeworks/core';
import { ApiError } from '../../../api/client';
import { tagsApi } from '../../../api/tags';
import type { TagInput, TagRow, TagsPage } from '../../../api/tagsTypes';
import { useToast } from '../../../components/Toast';
import { TagChip } from '../../../components/tags/TagChip';
import { TagDialog } from '../../../components/tags/TagDialog';
import { DeleteTagDialog } from './DeleteTagDialog';

const TH = 'px-3 py-2.5 font-bold';

function editNote(recordings: number): string | undefined {
  if (recordings === 0) return undefined;
  const which =
    recordings === 1
      ? 'the 1 recording that has this tag'
      : `the ${recordings} recordings that have this tag`;
  return `The new name and colour show on ${which}.`;
}

// Settings > Tags (W1 to W4, S7, S8): your tags, with what each one is for and how many recordings have it.
export function TagsSection() {
  const toast = useToast();
  const [page, setPage] = useState<TagsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TagRow | null>(null);
  const [deleting, setDeleting] = useState<TagRow | null>(null);
  const mounted = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusWhenLoaded = useRef(false);

  const load = useCallback(() => {
    tagsApi.list().then(
      (view) => {
        if (!mounted.current) return;
        setPage(view);
        setError(null);
      },
      () => {
        if (mounted.current) setError("Couldn't load your tags. Try again.");
      },
    );
  }, []);

  // After the tag a person acted on is gone (or the first one is added), the button they used is gone too, so focus
  // moves to the heading once the new list is on screen.
  useEffect(() => {
    if (page !== null && focusWhenLoaded.current) {
      focusWhenLoaded.current = false;
      heading.current?.focus();
    }
  }, [page]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  async function add(input: TagInput) {
    await tagsApi.add(input);
    setAdding(false);
    toast.show({ message: `${input.name} added.` });
    focusWhenLoaded.current = page !== null && page.rows.length === 0;
    load();
  }

  async function update(tag: TagRow, input: TagInput) {
    await tagsApi.update(tag.id, input);
    setEditing(null);
    toast.show({ message: `${input.name} saved.` });
    load();
  }

  async function remove(tag: TagRow) {
    try {
      await tagsApi.remove(tag.id);
      toast.show({ message: `${tag.name} deleted.` });
      focusWhenLoaded.current = true;
      load();
    } catch (e) {
      toast.show({ message: e instanceof ApiError ? e.message : `Could not delete ${tag.name}.` });
    }
    setDeleting(null);
  }

  const failure = error !== null && (
    <div className="grid justify-items-start gap-3">
      <p role="alert" data-testid="tags-error" className="text-meta text-danger">
        {error}
      </p>
      <button
        type="button"
        className="btn-ghost"
        onClick={() => {
          setError(null);
          load();
        }}
      >
        Retry
      </button>
    </div>
  );

  if (page === null)
    return error === null ? <p className="text-sm text-ink-muted">Loading tags…</p> : failure;

  const full = page.fullLabel !== null;
  const colourFor = () => leastUsedTagColour(page.rows.map((r) => r.colour));

  return (
    <section data-testid="tags-section" aria-label="Tags" className="panel grid gap-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 ref={heading} tabIndex={-1} className="text-lg font-bold text-ink">
            Tags
          </h2>
          <p className="text-meta text-ink-muted">
            Say what you want your recordings sorted by. When a summary is written, the model reads
            these descriptions and picks the tags that fit. A tag with no description is for adding
            by hand. Only you see your tags in ScribeWorks. Webhooks an admin sets up for the server
            get them too.
          </p>
        </div>
        {page.rows.length > 0 && (
          <button
            type="button"
            className="btn-signal whitespace-nowrap"
            disabled={full}
            onClick={() => setAdding(true)}
          >
            Add tag
          </button>
        )}
      </div>
      {failure}
      {full && (
        <p role="status" className="text-meta text-ink-muted">
          {page.fullLabel}
        </p>
      )}
      {page.rows.length === 0 ? (
        <div className="grid justify-items-center gap-2 px-4 py-10 text-center">
          <h3 className="text-base font-bold text-ink">No tags yet</h3>
          <p className="max-w-[460px] text-sm text-ink-muted">
            Start with something you often look for: a customer, a project, or a kind of meeting.
            Until you add one, your recordings and summaries stay as they are today.
          </p>
          <button type="button" className="btn-signal mt-2" onClick={() => setAdding(true)}>
            Add your first tag
          </button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-panel border border-edge">
            <table aria-label="Your tags" className="w-full border-collapse text-meta">
              <thead>
                <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
                  <th scope="col" className={TH}>
                    Tag
                  </th>
                  <th scope="col" className={TH}>
                    When it applies
                  </th>
                  <th scope="col" className={`${TH} text-right`}>
                    Recordings
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row) => (
                  <tr key={row.id} data-testid="tag-row" className="border-t border-edge align-top">
                    <td className="px-3 py-2.5">
                      <TagChip name={row.name} colour={row.colour} />
                    </td>
                    <td className="px-3 py-2.5 text-ink">
                      {row.description === '' ? (
                        <span className="text-ink-muted italic">
                          No description, so only you add this tag.
                        </span>
                      ) : (
                        row.description
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {row.recordings === 0 ? (
                        <span className="text-ink-muted">0</span>
                      ) : (
                        <Link
                          to={`/?tag=${encodeURIComponent(row.id)}`}
                          className="font-bold text-signal"
                        >
                          {row.recordings}
                          <span className="sr-only"> recordings with {row.name}</span>
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-3">
                        <button type="button" className="btn-ghost" onClick={() => setEditing(row)}>
                          Edit<span className="sr-only"> {row.name}</span>
                        </button>
                        <button
                          type="button"
                          className="font-bold text-danger"
                          onClick={() => setDeleting(row)}
                        >
                          Delete<span className="sr-only"> {row.name}</span>
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-baseline justify-between gap-3 text-meta text-ink-muted">
            <span className="max-w-[640px]">
              A new or changed tag is used from the next summary on. Recordings you already have
              keep their tags until you regenerate their summary or change them by hand.
            </span>
            <span className="whitespace-nowrap">{page.countLabel}</span>
          </div>
        </>
      )}
      {adding && (
        <TagDialog
          mode="add"
          initial={{ name: '', description: '', colour: colourFor() }}
          onSave={add}
          onClose={() => setAdding(false)}
        />
      )}
      {editing && (
        <TagDialog
          mode="edit"
          initial={{
            name: editing.name,
            description: editing.description,
            colour: editing.colour,
          }}
          note={editNote(editing.recordings)}
          onSave={(input) => update(editing, input)}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <DeleteTagDialog
          tag={deleting}
          onConfirm={() => remove(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
