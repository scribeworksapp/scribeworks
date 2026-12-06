import { api } from './client';
import type { SignInCheck, SignInSettings } from './signInSettingsTypes';

// C8: Settings › Sign-in. Admin only.
export const getSignInSettings = () => api.get<SignInSettings>('/api/admin/sign-in');
export const checkSignIn = () => api.get<SignInCheck>('/api/admin/sign-in/check');
