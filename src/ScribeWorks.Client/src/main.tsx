import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppRoutes } from './AppRoutes';
import { LiveHost } from './realtime/LiveHost';
import { MeProvider } from './SignInGate';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <MeProvider>
        <LiveHost>
          <AppRoutes />
        </LiveHost>
      </MeProvider>
    </BrowserRouter>
  </StrictMode>,
);
