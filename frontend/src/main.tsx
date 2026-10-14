// SPDX-License-Identifier: AGPL-3.0-or-later
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import App from './App';
import './i18n';
import './index.css';

// Apply saved theme (default: dark) — validate against allowlist to prevent injection
const VALID_THEMES = ['light', 'dark'];
const savedTheme = localStorage.getItem('theme');
const theme = savedTheme && VALID_THEMES.includes(savedTheme) ? savedTheme : 'dark';
document.documentElement.className = `theme-${theme}`;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 60000,
      gcTime: 5 * 60 * 1000,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            // Theme L2: the toasts follow the theme (dark: #1f2937 / ≈#f3f4f6 / #374151, unchanged)
            style: {
              background: 'var(--color-surface-secondary)',
              color: 'color-mix(in srgb, var(--color-content-primary) 95%, var(--color-surface-secondary))',
              border: '1px solid var(--color-border)',
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
