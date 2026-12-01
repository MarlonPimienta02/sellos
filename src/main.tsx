import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Prevent third-party browser extension injections (e.g. MetaMask inpage.js) from
// surfacing unhandled runtime errors inside the app preview when extensions fail to connect.
if (typeof window !== 'undefined') {
  const isExternalNoiseError = (source?: string, stack?: string, message?: string): boolean => {
    const combined = `${source || ''}\n${stack || ''}\n${message || ''}`;
    return (
      combined.includes('chrome-extension://') ||
      combined.includes('moz-extension://') ||
      combined.includes('safari-extension://') ||
      combined.includes('safari-web-extension://') ||
      combined.includes('Failed to connect to MetaMask') ||
      combined.includes('WebSocket closed without opened')
    );
  };

  window.addEventListener(
    'error',
    (event) => {
      const err = event.error as Error | undefined;
      if (isExternalNoiseError(event.filename, err?.stack, event.message || err?.message)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );

  window.addEventListener(
    'unhandledrejection',
    (event) => {
      const reason = event.reason as { message?: string; stack?: string } | string | undefined;
      const message = typeof reason === 'string' ? reason : reason?.message;
      const stack = typeof reason === 'object' ? reason?.stack : undefined;
      if (isExternalNoiseError(undefined, stack, message)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );
}

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
