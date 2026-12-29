import React from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { EQ_BANDS, EQ_PRESETS } from '../audio/audioEngine';
import type { EqState } from '../types';

interface EqualizerModalProps {
  eq: EqState;
  backgroundSafeMode: boolean;
  onDisableBackgroundSafeMode: () => void;
  onChange: (next: EqState) => void;
  onClose: () => void;
}

export const EqualizerModal: React.FC<EqualizerModalProps> = ({
  eq,
  backgroundSafeMode,
  onDisableBackgroundSafeMode,
  onChange,
  onClose,
}) => {
  const handlePreset = (name: string) => {
    const gains = EQ_PRESETS[name];
    if (!gains) return;
    onChange({
      ...eq,
      enabled: true,
      preset: name,
      gains: [...gains],
    });
  };

  const handleBandChange = (index: number, value: number) => {
    const nextGains = [...eq.gains];
    nextGains[index] = value;
    onChange({
      ...eq,
      enabled: true,
      preset: 'Custom',
      gains: nextGains,
    });
  };

  const handleReset = () => {
    onChange({
      enabled: true,
      preset: 'Flat',
      preamp: 0,
      gains: [...EQ_PRESETS.Flat],
    });
  };

  // Build SVG frequency response curve path
  const svgW = 620;
  const svgH = 60;
  const points = eq.gains.map((g, i) => {
    const x = 16 + (i / (EQ_BANDS.length - 1)) * (svgW - 32);
    const effective = eq.enabled ? g : 0;
    const y = svgH / 2 - (effective / 12) * (svgH * 0.42);
    return { x, y };
  });

  const buildSmoothPath = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return '';
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const midX = (curr.x + next.x) / 2;
      d += ` C ${midX} ${curr.y}, ${midX} ${next.y}, ${next.x} ${next.y}`;
    }
    return d;
  };

  const formatDb = (v: number) => {
    const clean = Math.abs(v) < 0.05 ? 0 : v;
    return clean > 0 ? `+${clean.toFixed(1)}` : clean.toFixed(1);
  };

  const curvePath = buildSmoothPath(points);
  const areaPath =
    points.length > 0
      ? `${curvePath} L ${points[points.length - 1].x} ${svgH} L ${points[0].x} ${svgH} Z`
      : '';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card glass-strong" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <SlidersHorizontal size={20} style={{ color: 'var(--accent-primary)' }} />
            <div>
              <h3>Equalizer 10-Band</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Preset aktif: <strong style={{ color: 'var(--text-primary)' }}>{eq.preset}</strong>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              className={`toggle-switch ${eq.enabled ? 'on' : ''}`}
              onClick={() => onChange({ ...eq, enabled: !eq.enabled })}
              title={eq.enabled ? 'Nonaktifkan EQ' : 'Aktifkan EQ'}
              aria-label="Toggle Equalizer"
            >
              <div className="toggle-thumb" />
            </button>
            <button className="glass-btn" onClick={handleReset} title="Reset ke Flat">
              <RotateCcw size={14} /> Reset
            </button>
            <button className="icon-btn" onClick={onClose} aria-label="Tutup">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Preset Chips */}
        {backgroundSafeMode && (
          <div className="eq-bg-banner">
            <span>
              <strong>Mode Layar Mati Stabil</strong> sedang aktif (audio langsung ke sistem HP).
              Matikan sementara untuk mendengar efek Equalizer 10-band.
            </span>
            <button
              className="glass-btn glass-btn-accent"
              style={{ padding: '6px 11px', fontSize: 11.5, flexShrink: 0 }}
              onClick={onDisableBackgroundSafeMode}
            >
              Aktifkan Studio EQ
            </button>
          </div>
        )}

        <div className="eq-presets">
          {Object.keys(EQ_PRESETS).map((name) => (
            <button
              key={name}
              className={`chip-pill ${eq.preset === name && eq.enabled ? 'active' : ''}`}
              onClick={() => handlePreset(name)}
            >
              {name}
            </button>
          ))}
        </div>

        {/* Real-Time Response Curve */}
        <div className="eq-curve-box">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            preserveAspectRatio="none"
            style={{ width: '100%', height: '100%', overflow: 'visible' }}
          >
            <defs>
              <linearGradient id="eqLineGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="var(--accent-primary)" />
                <stop offset="55%" stopColor="var(--accent-secondary)" />
                <stop offset="100%" stopColor="var(--accent-tertiary)" />
              </linearGradient>
              <linearGradient id="eqFillGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.35" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1={svgH / 2}
              x2={svgW}
              y2={svgH / 2}
              stroke="rgba(255,255,255,0.12)"
              strokeDasharray="4 4"
            />
            <path d={areaPath} fill="url(#eqFillGrad)" />
            <path
              d={curvePath}
              fill="none"
              stroke="url(#eqLineGrad)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            {points.map((pt, idx) => (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r="3.5"
                fill="#ffffff"
                stroke="var(--accent-primary)"
                strokeWidth="1.5"
              />
            ))}
          </svg>
        </div>

        {/* Sliders: Preamp + 10 Bands */}
        <div className="eq-sliders-grid" style={{ opacity: eq.enabled ? 1 : 0.45 }}>
          <div className="eq-band-col">
            <span className="eq-db-value">{formatDb(eq.preamp)}</span>
            <div className="eq-vslider-wrap">
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={eq.preamp}
                onChange={(e) =>
                  onChange({ ...eq, enabled: true, preamp: parseFloat(e.target.value) })
                }
                onDoubleClick={() => onChange({ ...eq, preamp: 0 })}
                className="eq-vslider"
                aria-label="Preamp"
                title="Klik ganda untuk reset ke 0 dB"
              />
            </div>
            <span className="eq-freq-label" style={{ color: 'var(--accent-secondary)' }}>
              PRE
            </span>
          </div>

          <div className="eq-divider" />

          {EQ_BANDS.map((band, idx) => {
            const val = eq.gains[idx] ?? 0;
            return (
              <div key={band.freq} className="eq-band-col">
                <span className="eq-db-value">{formatDb(val)}</span>
                <div className="eq-vslider-wrap">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={val}
                    onChange={(e) => handleBandChange(idx, parseFloat(e.target.value))}
                    onDoubleClick={() => handleBandChange(idx, 0)}
                    className="eq-vslider"
                    aria-label={`${band.label} Hz`}
                    title="Klik ganda untuk reset ke 0 dB"
                  />
                </div>
                <span className="eq-freq-label">{band.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
