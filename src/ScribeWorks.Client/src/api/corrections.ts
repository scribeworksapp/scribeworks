import { ApiError } from './client';
import type { CorrectionResultView, CorrectLineRequest, LineChangedBody } from './correctionsTypes';

// The 409 line_changed answer, with the line as it reads now. The shared client keeps only the error text of an error
// body, so this file reads the response itself.
export class LineChangedError extends ApiError {
  constructor(public readonly currentText: string) {
    super('line_changed', 409);
  }
}

const recordingBase = (recordingId: string) => `/api/recordings/${encodeURIComponent(recordingId)}`;

async function post(path: string, body?: CorrectLineRequest): Promise<CorrectionResultView> {
  const response = await fetch(path, {
    method: 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (response.ok) return (await response.json()) as CorrectionResultView;
  const parsed = (await response.json().catch(() => ({}))) as Partial<LineChangedBody> & {
    error?: string;
  };
  if (response.status === 409 && parsed.error === 'line_changed') {
    throw new LineChangedError(parsed.currentText ?? '');
  }
  throw new ApiError(parsed.error ?? `Request failed (${response.status})`, response.status);
}

export const correctionsApi = {
  // 409 line_changed (LineChangedError), 409 cleanup_running, 403 not_joined, 409 no_audio, 404.
  correct: (recordingId: string, index: number, request: CorrectLineRequest) =>
    post(`${recordingBase(recordingId)}/segments/${index}/correction`, request),
  // 409 line_changed (LineChangedError), 404.
  undo: (recordingId: string, correctionId: string) =>
    post(`${recordingBase(recordingId)}/corrections/${encodeURIComponent(correctionId)}/undo`),
};
