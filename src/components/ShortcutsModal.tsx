import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Space', label: 'Putar / Jeda' },
  { key: '← / →', label: 'Mundur / Maju 5 detik' },
  { key: 'Shift + ← / →', label: 'Lagu Sebelum / Berikutnya' },
  { key: '↑ / ↓', label: 'Volume Naik / Turun' },
  { key: 'M', label: 'Mute / Unmute' },
  { key: 'S', label: 'Mode Acak (Shuffle)' },
  { key: 'R', label: 'Mode Ulang (Repeat)' },
  { key: 'L', label: 'Buka / Tutup Lirik' },
  { key: 'Q', label: 'Buka / Tutup Antrean' },
  { key: 'E', label: 'Buka Equalizer' },
  { key: 'G', label: 'Google Drive & Link Online' },
  { key: 'T', label: 'Buka Sleep Timer' },
  { key: 'F', label: 'Layar Penuh YouTube Music' },
  { key: 'V', label: 'Ganti Mode Lagu / Video' },
  { key: 'P', label: 'Mode Mini Player' },
  { key: '/', label: 'Fokus Pencarian' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card glass-strong" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <Keyboard size={20} style={{ color: 'var(--accent-primary)' }} />
            <div>
              <h3>Keyboard Shortcuts</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Kontrol cepat pemutar musik langsung dari keyboard
              </div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="shortcut-grid">
          {SHORTCUTS.map((item) => (
            <div key={item.key} className="shortcut-row">
              <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
              <kbd>{item.key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
