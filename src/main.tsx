import * as Sentry from '@sentry/react';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { APP_VERSION, SENTRY_DSN } from './constants/config';

// Mantine CSS imports
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './index.css';

import { localStorageColorSchemeManager, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
// @ts-expect-error The site's own plain JavaScript has no types
import { analytics } from '../public/site/analytics.js';
import { siteColors, theme } from './theme';

// Initialize Sentry for error tracking
Sentry.init({
  dsn: SENTRY_DSN,
  integrations: [],
  // Set tracesSampleRate to 1.0 to capture 100% of transactions for performance monitoring
  tracesSampleRate: 1.0,
  // Enable source maps for better error reporting
  release: APP_VERSION,
});

analytics();

// A new key, so the choice made with the old light and dark switch no longer counts.
const schemes = localStorageColorSchemeManager({ key: 'site-scheme' });

const Root = () => (
  <React.StrictMode>
    <MantineProvider
      theme={theme}
      cssVariablesResolver={siteColors}
      defaultColorScheme="auto"
      colorSchemeManager={schemes}
    >
      <Notifications position="top-right" zIndex={1000} limit={5} />
      <App />
    </MantineProvider>
  </React.StrictMode>
);

ReactDOM.createRoot(document.getElementById('root')!).render(<Root />);
