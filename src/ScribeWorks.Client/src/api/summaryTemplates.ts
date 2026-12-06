import { api } from './client';
import type {
  SaveTemplateRequest,
  TemplatesPage,
  TemplateView,
  TryRequest,
  TryResponse,
} from './summaryTemplatesTypes';

const base = '/api/summary-templates';
const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

export const summaryTemplatesApi = {
  list: () => api.get<TemplatesPage>(base),
  blank: () => api.get<TemplateView>(`${base}/new`),
  get: (id: string) => api.get<TemplateView>(one(id)),
  create: (request: SaveTemplateRequest) => api.post<TemplateView>(base, request),
  update: (id: string, request: SaveTemplateRequest) => api.put<TemplateView>(one(id), request),
  remove: (id: string) => api.del<void>(one(id)),
  reset: (id: string) => api.post<TemplateView>(`${one(id)}/reset`),
  duplicate: (id: string) => api.post<TemplateView>(`${one(id)}/duplicate`),
  try: (request: TryRequest) => api.post<TryResponse>(`${base}/try`, request),
};
