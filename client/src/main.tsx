import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppRoutes } from './App';
import { AuthProvider } from './auth/AuthContext';
import { applySavedTheme } from './lib/theme';
import { ServiceStatusProvider } from './status/ServiceStatusContext';
import './i18n';
import './styles/tokens.css';
import './styles/global.css';

applySavedTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ServiceStatusProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ServiceStatusProvider>
    </BrowserRouter>
  </StrictMode>,
);
