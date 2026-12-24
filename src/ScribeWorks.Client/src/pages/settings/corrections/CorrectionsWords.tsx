import type { CorrectedWord } from '../../../api/adminCorrectionsTypes';
import { CheckIcon } from '../../../components/icons';

const SHOWN = 6;
const TH = 'px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-ink-muted';

// W13: the words most often corrected, each with every form it was heard as.
export function CorrectionsWords({
  words,
  total,
  onAdd,
}: {
  words: CorrectedWord[];
  total: number;
  onAdd: (word: CorrectedWord) => void;
}) {
  const shown = words.slice(0, SHOWN);
  return (
    <div className="panel grid gap-2 p-4" data-testid="corrections-words">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-base font-bold text-ink">Words most often corrected</h3>
        <span className="text-meta text-ink-muted">
          First {shown.length} of {total}
        </span>
      </div>
      <table className="w-full border-collapse text-meta">
        <thead>
          <tr>
            <th scope="col" className={TH}>
              Corrected to
            </th>
            <th scope="col" className={TH}>
              Was written as
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Times
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Recordings
            </th>
            <th scope="col" className={TH}>
              <span className="sr-only">Server vocabulary</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((word) => (
            <tr key={word.writeAs} className="border-t border-edge">
              <th scope="row" className="px-3 py-2.5 text-left font-bold text-ink">
                {word.writeAs}
              </th>
              <td className="px-3 py-2.5">
                <ul className="flex flex-wrap gap-1.5">
                  {word.heardAs.map((h) => (
                    <li
                      key={h.text}
                      className="rounded-lg border border-edge bg-ground px-2 py-0.5 text-ink"
                    >
                      {h.text} <span className="text-ink-muted">{h.times}</span>
                    </li>
                  ))}
                </ul>
              </td>
              <td className="px-3 py-2.5 text-right font-mono text-ink">{word.times}</td>
              <td className="px-3 py-2.5 text-right font-mono text-ink">{word.recordings}</td>
              <td className="px-3 py-2.5 text-right">
                {word.inServerVocabulary ? (
                  <span className="inline-flex items-center gap-1.5 text-ink-muted">
                    <CheckIcon aria-hidden="true" className="size-4" />
                    In server vocabulary
                  </span>
                ) : (
                  <button type="button" className="btn-ghost" onClick={() => onAdd(word)}>
                    Add to server vocabulary
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
