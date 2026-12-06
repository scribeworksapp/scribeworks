import { api } from './client';
import type { ConsentDecision, ConsentDecisionRequest, ConsentView } from './consentTypes';

const path = (requestId: string) => `/api/oauth/consent/${encodeURIComponent(requestId)}`;

export const consentApi = {
  get: (requestId: string) => api.get<ConsentView>(path(requestId)),
  decide: (requestId: string, body: ConsentDecisionRequest) =>
    api.post<ConsentDecision>(path(requestId), body),
};
