import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/index.css';

// Register offline-capable PWA Service Worker (works on HTTPS / GitHub Pages & localhost)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const isSecureOrLocal =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (isSecureOrLocal) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration errors in restricted dev contexts
      });
    }
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
