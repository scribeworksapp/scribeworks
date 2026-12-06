import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppRoutes } from './AppRoutes';
import { ToastProvider } from './components/Toast';
import { LiveHost } from './realtime/LiveHost';
import { MeProvider } from './SignInGate';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <MeProvider>
        <LiveHost>
          <ToastProvider>
            <AppRoutes />
          </ToastProvider>
        </LiveHost>
      </MeProvider>
    </BrowserRouter>
  </StrictMode>,
);
