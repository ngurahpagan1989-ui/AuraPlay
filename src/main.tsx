import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/index.css';

declare global {
  interface Window {
    __AURAPLAY_BOOTED__?: boolean;
  }
}

window.__AURAPLAY_BOOTED__ = true;

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Terjadi kesalahan tak terduga.',
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            background: '#07080e',
            color: '#f5f7ff',
          }}
        >
          <div
            className="glass-strong"
            style={{
              maxWidth: 440,
              padding: 24,
              borderRadius: 22,
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18 }}>AuraPlay Mengalami Gangguan</h3>
            <p style={{ margin: 0, fontSize: 13, color: 'rgba(226,232,255,0.7)' }}>
              {this.state.message}
            </p>
            <button
              className="glass-btn glass-btn-accent"
              onClick={() => window.location.reload()}
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Register offline-capable PWA Service Worker in production builds
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.DEV) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            void reg.unregister();
          }
        })
        .catch(() => {});
      return;
    }

    const isSecureOrLocal =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (isSecureOrLocal) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration errors in restricted contexts
      });
    }
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
