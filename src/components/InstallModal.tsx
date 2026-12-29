import React from 'react';
import {
  CheckCircle2,
  Download,
  Headphones,
  Share,
  ShieldCheck,
  Smartphone,
  SlidersHorizontal,
  X,
} from 'lucide-react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallModalProps {
  isInstalled: boolean;
  isIOS: boolean;
  canPromptInstall: boolean;
  backgroundSafeMode: boolean;
  onTriggerInstall: () => void;
  onToggleBackgroundSafeMode: (enabled: boolean) => void;
  onClose: () => void;
}

export const InstallModal: React.FC<InstallModalProps> = ({
  isInstalled,
  isIOS,
  canPromptInstall,
  backgroundSafeMode,
  onTriggerInstall,
  onToggleBackgroundSafeMode,
  onClose,
}) => {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card compact glass-strong" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <Smartphone size={20} style={{ color: 'var(--accent-secondary)' }} />
            <div>
              <h3>Aplikasi HP & Layar Mati</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Install ke layar utama HP & atur pemutaran latar belakang
              </div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        {/* Section 1: PWA Install */}
        <div className="pwa-section-box">
          <div className="pwa-section-title">
            <Download size={15} style={{ color: 'var(--accent-primary)' }} />
            <span>Install AuraPlay di Handphone (PWA)</span>
          </div>

          {isInstalled ? (
            <div className="pwa-status-ok">
              <CheckCircle2 size={16} />
              <span>AuraPlay sudah terinstal sebagai aplikasi mandiri di perangkat ini!</span>
            </div>
          ) : canPromptInstall ? (
            <>
              <p className="pwa-desc">
                Pasang AuraPlay ke layar utama HP agar tampil layar penuh tanpa bilah browser dan
                tetap bisa dibuka saat <strong>offline</strong>.
              </p>
              <button
                className="glass-btn glass-btn-accent"
                style={{ width: '100%', padding: '11px 14px' }}
                onClick={onTriggerInstall}
              >
                <Download size={16} /> Install AuraPlay ke HP Sekarang
              </button>
            </>
          ) : isIOS ? (
            <div className="pwa-steps">
              <p className="pwa-desc" style={{ marginBottom: 8 }}>
                Untuk memasang di <strong>iPhone / iPad (Safari)</strong>:
              </p>
              <div className="pwa-step-item">
                <span className="pwa-step-num">1</span>
                <span>
                  Ketuk tombol <strong>Bagikan / Share</strong>{' '}
                  <Share size={13} style={{ verticalAlign: 'middle' }} /> di bagian bawah Safari.
                </span>
              </div>
              <div className="pwa-step-item">
                <span className="pwa-step-num">2</span>
                <span>
                  Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                </span>
              </div>
            </div>
          ) : (
            <div className="pwa-steps">
              <p className="pwa-desc" style={{ marginBottom: 8 }}>
                Saat dibuka lewat link <strong>GitHub Pages (HTTPS)</strong> di Chrome/Edge HP:
              </p>
              <div className="pwa-step-item">
                <span className="pwa-step-num">1</span>
                <span>
                  Ketuk menu browser (<strong>⋮</strong>) di pojok kanan atas.
                </span>
              </div>
              <div className="pwa-step-item">
                <span className="pwa-step-num">2</span>
                <span>
                  Pilih <strong>Install aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Section 2: Screen-Off Background Playback */}
        <div className="pwa-section-box">
          <div className="pwa-toggle-header">
            <div className="pwa-section-title" style={{ marginBottom: 0 }}>
              <ShieldCheck size={16} style={{ color: 'var(--accent-secondary)' }} />
              <span>Mode Layar Mati Stabil</span>
            </div>
            <button
              className={`toggle-switch ${backgroundSafeMode ? 'on' : ''}`}
              onClick={() => onToggleBackgroundSafeMode(!backgroundSafeMode)}
              aria-label="Toggle Mode Layar Mati Stabil"
            >
              <div className="toggle-thumb" />
            </button>
          </div>

          <p className="pwa-desc">
            {backgroundSafeMode ? (
              <>
                <strong>Aktif (Audio Native HP):</strong> Musik tetap berputar mulus saat layar HP
                dimatikan atau pindah aplikasi, hemat baterai, serta mendukung penuh tombol{' '}
                <strong>Lock Screen & headset Bluetooth</strong>.
              </>
            ) : (
              <>
                <strong>Mode Studio EQ 10-Band:</strong> Equalizer & spektrum real-time aktif.
                Mendukung Lock Screen Android Chrome. Jika musik sempat jeda saat layar HP dikunci
                (terutama di iPhone atau HP hemat baterai agresif), aktifkan sakelar di atas.
              </>
            )}
          </p>

          <div className="pwa-tip-row">
            <Headphones size={14} style={{ flexShrink: 0, color: 'var(--accent-primary)' }} />
            <span>
              Kontrol <strong>Play, Pause, Next, Prev, Seek & Cover Album</strong> otomatis muncul
              di layar kunci (Lock Screen).
            </span>
          </div>

          {backgroundSafeMode && (
            <div className="pwa-tip-row" style={{ marginTop: 6 }}>
              <SlidersHorizontal size={14} style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
              <span>
                Catatan: Equalizer 10-band dinonaktifkan sementara selama Mode Layar Mati Stabil aktif.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
