import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource-variable/exo-2';
import './styles/app.css';
import './styles/sapin.css';
import App from './App';
import { readInvite } from './sync/manager';

readInvite();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Hors ligne et installation : service worker en production uniquement (pas de cache pendant le développement).
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
