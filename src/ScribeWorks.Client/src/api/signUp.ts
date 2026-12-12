import { api } from './client';
import type { SignUpRequest, SignUpSettings } from './signUpTypes';

// K6: sign-up mode and allowed domains. Admin only. The server answers a PUT with the same view as the GET.
export const getSignUp = () => api.get<SignUpSettings>('/api/admin/sign-up');
export const setSignUp = (request: SignUpRequest) =>
  api.put<SignUpSettings>('/api/admin/sign-up', request);
