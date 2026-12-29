import React, { useState } from 'react';
import { Moon, Plus, PowerOff, Timer, X } from 'lucide-react';
import type { SleepTimerState } from '../types';
import { formatTime } from '../utils/lrcParser';

interface SleepTimerModalProps {
  timer: SleepTimerState;
  onStartDuration: (minutes: number) => void;
  onStartEndOfTrack: () => void;
  onAddMinutes: (minutes: number) => void;
  onCancel: () => void;
  onClose: () => void;
}

const PRESET_MINUTES = [5, 15, 30, 45, 60];

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({
  timer,
  onStartDuration,
  onStartEndOfTrack,
  onAddMinutes,
  onCancel,
  onClose,
}) => {
  const [customMinutes, setCustomMinutes] = useState('20');
  const parsedCustom = parseInt(customMinutes, 10);
  const isCustomValid = Number.isInteger(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 480;

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCustomValid) {
      onStartDuration(parsedCustom);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card compact glass-strong" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <Moon size={20} style={{ color: 'var(--accent-secondary)' }} />
            <div>
              <h3>Sleep Timer</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Musik otomatis mengecil halus (fade-out) sebelum berhenti
              </div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        {timer.active ? (
          <div className="timer-active-box">
            <Timer size={22} style={{ color: 'var(--accent-secondary)' }} />
            {timer.mode === 'end-of-track' ? (
              <>
                <div style={{ fontSize: 16, fontWeight: 700 }}>Berhenti di Akhir Lagu Ini</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Pemutaran akan dijeda otomatis begitu lagu saat ini selesai.
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
                  SISA WAKTU
                </div>
                <div className="timer-countdown">{formatTime(timer.remainingSec)}</div>
              </>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              {timer.mode === 'duration' && (
                <button className="glass-btn" onClick={() => onAddMinutes(5)}>
                  <Plus size={14} /> 5 Menit
                </button>
              )}
              <button
                className="glass-btn"
                style={{
                  background: 'rgba(244, 63, 94, 0.2)',
                  borderColor: 'rgba(244, 63, 94, 0.4)',
                  color: '#fda4af',
                }}
                onClick={onCancel}
              >
                <PowerOff size={14} /> Matikan Timer
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="timer-grid">
              {PRESET_MINUTES.map((min) => (
                <button
                  key={min}
                  className="glass-btn"
                  style={{ padding: '12px 10px' }}
                  onClick={() => onStartDuration(min)}
                >
                  {min} menit
                </button>
              ))}
              <button
                className="glass-btn"
                style={{
                  padding: '12px 10px',
                  borderColor: 'rgba(var(--accent-secondary-rgb), 0.4)',
                  background: 'rgba(var(--accent-secondary-rgb), 0.14)',
                }}
                onClick={onStartEndOfTrack}
              >
                Akhir Lagu
              </button>
            </div>

            <form onSubmit={handleCustomSubmit} style={{ display: 'flex', gap: 8 }}>
              <input
                type="number"
                min={1}
                max={480}
                step={1}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                className="glass-input"
                placeholder="Durasi kustom 1–480 menit"
                aria-label="Durasi kustom dalam menit"
              />
              <button
                type="submit"
                className="glass-btn glass-btn-accent"
                style={{ flexShrink: 0, opacity: isCustomValid ? 1 : 0.45 }}
                disabled={!isCustomValid}
              >
                Mulai Timer
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
