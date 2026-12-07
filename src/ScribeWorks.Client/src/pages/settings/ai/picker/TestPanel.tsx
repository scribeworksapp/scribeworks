import { useEffect, useState } from 'react';
import { ApiError } from '../../../../api/client';
import { aiApi } from '../../../../api/ai';
import type {
  AiTask,
  ModelRefView,
  ModelTestView,
  SampleRecordingView,
} from '../../../../api/aiTypes';

type Outcome = { kind: 'ok'; view: ModelTestView } | { kind: 'failed'; message: string };

export function TestPanel({
  task,
  model,
  modelName,
  taskName,
}: {
  task: AiTask;
  model: ModelRefView;
  modelName: string;
  taskName: string;
}) {
  const [samples, setSamples] = useState<SampleRecordingView[]>([]);
  const [sampleId, setSampleId] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    let live = true;
    aiApi
      .samples()
      .then((next) => {
        if (!live) return;
        setSamples(next);
        setSampleId((current) => current || (next[0]?.id ?? ''));
      })
      .catch(() => live && setSamples([]));
    return () => {
      live = false;
    };
  }, []);

  async function run() {
    setBusy(true);
    setOutcome(null);
    try {
      const view = await aiApi.testModel({ model, task, recordingId: sampleId });
      setOutcome({ kind: 'ok', view });
    } catch (error) {
      setOutcome({
        kind: 'failed',
        message: error instanceof ApiError ? error.message : 'The test could not run.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Test" data-testid="picker-test-panel" className="panel p-3">
      <h4 className="font-bold">
        Test {modelName} on {taskName}
      </h4>
      <select
        aria-label="Sample recording"
        data-testid="picker-sample"
        value={sampleId}
        onChange={(event) => setSampleId(event.target.value)}
      >
        {samples.map((sample) => (
          <option key={sample.id} value={sample.id}>
            Sample: {sample.label}
          </option>
        ))}
      </select>
      <p className="text-sm">
        Runs the real {taskName} prompt on a recording you pick. It costs what it says below.
      </p>
      <button
        type="button"
        className="btn-ghost"
        data-testid="picker-run-test"
        disabled={busy || sampleId === ''}
        onClick={run}
      >
        {busy ? 'Testing…' : 'Run test'}
      </button>
      {outcome?.kind === 'ok' && (
        <div data-testid="picker-test-result">
          <p className="font-bold" data-testid="picker-test-answered">
            {outcome.view.answeredLabel}
          </p>
          <p className="font-mono" data-testid="picker-test-usage">
            {outcome.view.usageLabel}
          </p>
          {outcome.view.sections.map((section) => (
            <div key={section.heading}>
              <h5 className="font-bold">{section.heading}</h5>
              <p>{section.text}</p>
            </div>
          ))}
          <p className="text-sm">{outcome.view.note}</p>
        </div>
      )}
      {outcome?.kind === 'failed' && (
        <div role="alert" data-testid="picker-test-failed">
          <b>The test failed</b> <span>{outcome.message}</span>
          <p className="text-sm">You can still choose this model.</p>
        </div>
      )}
    </section>
  );
}
