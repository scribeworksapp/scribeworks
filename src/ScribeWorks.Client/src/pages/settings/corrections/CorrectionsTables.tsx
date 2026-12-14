import type { CorrectionsPageView } from '../../../api/adminCorrectionsTypes';

const TH = 'px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-ink-muted';
const NUM = 'px-3 py-2.5 text-right font-mono text-ink';

function Figures({
  title,
  head,
  rows,
}: {
  title: string;
  head: string;
  rows: { name: string; corrections: number; words: number; per1000: number }[];
}) {
  return (
    <div className="panel grid gap-2 p-4" data-testid={`corrections-${head.toLowerCase()}`}>
      <h3 className="text-base font-bold text-ink">{title}</h3>
      <table className="w-full border-collapse text-meta">
        <thead>
          <tr>
            <th scope="col" className={TH}>
              {head}
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Corrections
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Words
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Per 1,000
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t border-edge">
              <th scope="row" className="px-3 py-2.5 text-left font-normal text-ink">
                {r.name}
              </th>
              <td className={NUM}>{r.corrections.toLocaleString('en-US')}</td>
              <td className={NUM}>{r.words.toLocaleString('en-US')}</td>
              <td className={`${NUM} font-bold`}>{r.per1000.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// W13: by speech model, by language (with its note), and the recordings with the most corrections. No title and no link (D26).
export function CorrectionsTables({ view }: { view: CorrectionsPageView }) {
  const hasFigures = view.byModel.length > 0 || view.byLanguage.length > 0;
  return (
    <>
      {hasFigures && (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            {view.byModel.length > 0 && (
              <Figures
                title="By speech model"
                head="Model"
                rows={view.byModel.map((m) => ({ ...m, name: m.model }))}
              />
            )}
            {view.byLanguage.length > 0 && (
              <Figures
                title="By language"
                head="Language"
                rows={view.byLanguage.map((l) => ({ ...l, name: l.language }))}
              />
            )}
          </div>
          <p className="text-meta text-ink-muted">
            Both tables count only words the speech model misheard. A low number can also mean
            nobody has read the transcripts.
          </p>
        </>
      )}
      {view.recordings.length > 0 && (
        <div className="panel grid gap-2 p-4" data-testid="corrections-recordings">
          <h3 className="text-base font-bold text-ink">Recordings with the most corrections</h3>
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Owner
                </th>
                <th scope="col" className={TH}>
                  Recorded
                </th>
                <th scope="col" className={TH}>
                  Length
                </th>
                <th scope="col" className={TH}>
                  Model
                </th>
                <th scope="col" className={`${TH} text-right`}>
                  Corrections
                </th>
              </tr>
            </thead>
            <tbody>
              {view.recordings.map((r, i) => (
                <tr key={`${r.ownerName}-${r.recordedLabel}-${i}`} className="border-t border-edge">
                  <th scope="row" className="px-3 py-2.5 text-left font-bold text-ink">
                    {r.ownerName}
                  </th>
                  <td className="px-3 py-2.5 text-ink">{r.recordedLabel}</td>
                  <td className="px-3 py-2.5 font-mono text-ink">{r.lengthLabel}</td>
                  <td className="px-3 py-2.5 text-ink">{r.model}</td>
                  <td className={`${NUM} font-bold`}>{r.corrections}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
