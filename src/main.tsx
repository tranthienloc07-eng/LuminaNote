import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

const scheduleSwRegistration = () => {
  const run = () => {
    void import('virtual:pwa-register')
      .then(({ registerSW }) => {
        registerSW({ immediate: false });
      })
      .catch(() => {
        // Ignore SW registration failure in restricted environments
      });
  };

  const idleFn = (
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }
  ).requestIdleCallback;

  if (typeof idleFn === 'function') {
    idleFn(run, { timeout: 2000 });
  } else {
    globalThis.setTimeout(run, 1000);
  }
};

if (document.readyState === 'complete') {
  scheduleSwRegistration();
} else {
  window.addEventListener('load', scheduleSwRegistration, { once: true });
}

