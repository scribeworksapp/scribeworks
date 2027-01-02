import { counted } from '../findings/track';
import { ApiError, throwIfNotOk } from './client';
import type { CorrectionResultView, CorrectLineRequest, LineChangedBody } from './correctionsTypes';

// The 409 line_changed answer, with the line as it reads now. The shared client keeps only the error text of an error
// body, so this file reads that one body itself.
export class LineChangedError extends ApiError {
  constructor(public readonly currentText: string) {
    super('line_changed', 409);
  }
}

const recordingBase = (recordingId: string) => `/api/recordings/${encodeURIComponent(recordingId)}`;

function isLineChanged(body: unknown): body is LineChangedBody {
  const parsed = body as Partial<LineChangedBody> | null;
  return parsed?.error === 'line_changed' && typeof parsed.currentText === 'string';
}

async function post(path: string, body?: CorrectLineRequest): Promise<CorrectionResultView> {
  const response = await fetch(path, {
    method: 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (response.status === 409) {
    const parsed: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    if (isLineChanged(parsed)) throw new LineChangedError(parsed.currentText);
  }
  await throwIfNotOk(path, response);
  return (await response.json()) as CorrectionResultView;
}

export const correctionsApi = {
  // 409 line_changed (LineChangedError), 409 cleanup_running, 403 not_joined, 409 no_audio, 404.
  correct: (recordingId: string, index: number, request: CorrectLineRequest) =>
    counted(
      'transcript.corrected',
      post(`${recordingBase(recordingId)}/segments/${index}/correction`, request),
    ),
  // 409 line_changed (LineChangedError), 404.
  undo: (recordingId: string, correctionId: string) =>
    post(`${recordingBase(recordingId)}/corrections/${encodeURIComponent(correctionId)}/undo`),
};
