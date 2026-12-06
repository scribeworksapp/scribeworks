import { useEffect } from 'react';
import { Outlet, useNavigate, useRoutes, type RouteObject } from 'react-router-dom';
import { setOnUnauthorized } from './api/client';
import { ConsentPage } from './pages/consent/ConsentPage';
import { DeliveryPage } from './pages/DeliveryPage';
import { DeviceSignInPage } from './pages/DeviceSignInPage';
import { InvitePage } from './pages/InvitePage';
import { PendingPage } from './pages/PendingPage';
import { RecordingPage } from './pages/RecordingPage';
import { RecordingsPage } from './pages/RecordingsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ActivityPage } from './pages/settings/agents/ActivityPage';
import { TemplateEditorPage } from './pages/settings/summaries/TemplateEditorPage';
import { SignInPage } from './pages/SignInPage';
import { VerifySignaturePage } from './pages/VerifySignaturePage';
import { WebhookPage } from './pages/WebhookPage';
import { RequireSignIn } from './SignInGate';
import { Shell } from './Shell';

const routes: RouteObject[] = [
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/invite/:token', element: <InvitePage /> },
  { path: '/pending', element: <PendingPage /> },
  // Outside the sign-in gate: the page answers a signed-out visitor itself (S9).
  { path: '/oauth/consent', element: <ConsentPage /> },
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
      { path: '/settings/:section?', element: <SettingsPage /> },
      { path: '/settings/agents/activity', element: <ActivityPage /> },
      { path: '/settings/summary-templates/:id', element: <TemplateEditorPage /> },
      { path: '/settings/webhooks/new', element: <WebhookPage /> },
      { path: '/settings/webhooks/verify', element: <VerifySignaturePage /> },
      { path: '/settings/webhooks/:id', element: <WebhookPage /> },
      { path: '/settings/webhooks/:id/deliveries', element: <WebhookPage /> },
      { path: '/settings/webhooks/:id/deliveries/:deliveryId', element: <DeliveryPage /> },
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
