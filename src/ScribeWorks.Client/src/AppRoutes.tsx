import { useEffect } from 'react';
import { Outlet, useNavigate, useRoutes, type RouteObject } from 'react-router-dom';
import { setOnUnauthorized } from './api/client';
import { DeviceSignInPage } from './pages/DeviceSignInPage';
import { PendingPage } from './pages/PendingPage';
import { RecordingPage } from './pages/RecordingPage';
import { RecordingsPage } from './pages/RecordingsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TemplateEditorPage } from './pages/settings/summaries/TemplateEditorPage';
import { SignInPage } from './pages/SignInPage';
import { RequireSignIn } from './SignInGate';
import { Shell } from './Shell';

const routes: RouteObject[] = [
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/pending', element: <PendingPage /> },
  {
    element: (
      <RequireSignIn allowPending>
        <Outlet />
      </RequireSignIn>
    ),
    children: [{ path: '/device-sign-in', element: <DeviceSignInPage /> }],
  },
  {
    element: (
      <RequireSignIn>
        <Shell />
      </RequireSignIn>
    ),
    children: [
      { index: true, element: <RecordingsPage /> },
      { path: '/recordings/:id', element: <RecordingPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/settings/summary-templates/:id', element: <TemplateEditorPage /> },
      { path: '/settings/:section', element: <SettingsPage /> },
    ],
  },
];

// The full route table, separate from main.tsx so page-level component tests
// can mount the exact routing the real app uses.
export function AppRoutes() {
  const navigate = useNavigate();
  // Every 401 from the API ends up on the sign-in page.
  useEffect(() => setOnUnauthorized((url) => navigate(url)), [navigate]);
  return useRoutes(routes);
}
