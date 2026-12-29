import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/audioEngine';
import type { AdaptivePalette, VisualizerMode } from '../types';
import { DEFAULT_PALETTE } from '../utils/colorExtract';

interface VisualizerProps {
  mode: VisualizerMode;
  isPlaying: boolean;
  palette?: AdaptivePalette;
  mini?: boolean;
}

export const Visualizer: React.FC<VisualizerProps> = ({
  mode,
  isPlaying,
  palette = DEFAULT_PALETTE,
  mini = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<Float32Array>(new Float32Array(64));
  const propsRef = useRef({ mode, isPlaying, palette, mini });
  propsRef.current = { mode, isPlaying, palette, mini };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const freqData = new Uint8Array(1024);
    const waveData = new Uint8Array(1024);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const drawRoundedBar = (x: number, y: number, bw: number, bh: number, radius: number) => {
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, bw, bh, radius);
      } else {
        ctx.rect(x, y, bw, bh);
      }
      ctx.fill();
    };

    const render = () => {
      // Stop rendering when tab/screen is hidden to save battery & keep background playback alive
      if (document.hidden) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(render);

      const {
        mode: curMode,
        isPlaying: curPlaying,
        palette: curPalette,
        mini: curMini,
      } = propsRef.current;

      phase += curPlaying ? 0.06 : 0.018;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      if (w < 12 || h < 12) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const analyser = audioEngine.getAnalyser();
      const hasLiveSignal = Boolean(analyser && curPlaying);
      const isDirectPlaying = Boolean(!analyser && curPlaying);

      if (hasLiveSignal && analyser) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(waveData);
      }

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, curPalette.primary);
      grad.addColorStop(0.55, curPalette.secondary);
      grad.addColorStop(1, curPalette.tertiary);

      if (curMode === 'bars' || curMini) {
        const barCount = curMini ? 28 : Math.min(54, Math.max(24, Math.floor(w / 9)));
        const gap = curMini ? 3 : 4;
        const barW = Math.max(2.5, (w - gap * (barCount - 1) - 16) / barCount);
        const startX = (w - (barW * barCount + gap * (barCount - 1))) / 2;
        const maxBarH = Math.max(4, h - (curMini ? 12 : 20));
        const peaks = peaksRef.current;

        for (let i = 0; i < barCount; i++) {
          let norm = 0;
          if (hasLiveSignal) {
            const startBin = Math.floor(Math.pow(i / barCount, 1.55) * 260) + 1;
            const endBin = Math.max(
              startBin + 1,
              Math.floor(Math.pow((i + 1) / barCount, 1.55) * 260) + 2
            );
            let sum = 0;
            for (let b = startBin; b < endBin && b < freqData.length; b++) {
              sum += freqData[b];
            }
            norm = Math.pow(sum / ((endBin - startBin) * 255), 0.92);
          } else if (isDirectPlaying) {
            // Smooth multi-harmonic rhythmic motion when playing in Native Background-Safe Mode
            const centerEnv = Math.sin(((i + 0.5) / barCount) * Math.PI);
            const pulse =
              0.42 +
              0.28 * Math.sin(phase * 1.9 + i * 0.42) +
              0.18 * Math.cos(phase * 3.1 - i * 0.25) +
              0.12 * Math.sin(phase * 4.7 + i * 0.9);
            norm = Math.max(0.08, Math.min(0.95, pulse * (0.45 + 0.55 * centerEnv)));
          } else {
            norm =
              0.08 +
              0.06 * Math.sin(phase * 1.4 + i * 0.35) * Math.cos(phase * 0.7 - i * 0.14);
          }

          const targetH = Math.max(3, norm * maxBarH);
          const prevPeak = peaks[i] || 0;
          const nextPeak =
            targetH > prevPeak ? targetH : Math.max(targetH, prevPeak - (curMini ? 0.8 : 1.15));
          peaks[i] = nextPeak;

          const x = startX + i * (barW + gap);
          const y = h - 8 - targetH;

          const vGrad = ctx.createLinearGradient(x, h - 8, x, y);
          vGrad.addColorStop(0, `rgba(${curPalette.primaryRgb}, 0.45)`);
          vGrad.addColorStop(0.6, curPalette.secondary);
          vGrad.addColorStop(1, '#ffffff');

          ctx.fillStyle = vGrad;
          drawRoundedBar(x, y, barW, targetH, Math.min(4, barW / 2));

          if (!curMini) {
            const capY = h - 8 - nextPeak - 3;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
            ctx.fillRect(x, Math.max(4, capY), barW, 2);
          }
        }
      } else if (curMode === 'radial') {
        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.max(4, Math.min(w, h) * 0.24);
        const maxExtend = Math.max(4, Math.min(w, h) * 0.24);
        const spokes = 60;

        const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, baseR * 1.7);
        coreGrad.addColorStop(0, `rgba(${curPalette.primaryRgb}, 0.55)`);
        coreGrad.addColorStop(0.6, `rgba(${curPalette.secondaryRgb}, 0.18)`);
        coreGrad.addColorStop(1, 'transparent');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 1.7, 0, Math.PI * 2);
        ctx.fill();

        for (let i = 0; i < spokes; i++) {
          const angle = (i / spokes) * Math.PI * 2 - Math.PI / 2 + phase * 0.18;
          let mag = 0;
          if (hasLiveSignal) {
            const bin = Math.floor((i % (spokes / 2)) * 5) + 2;
            mag = (freqData[bin] || 0) / 255;
          } else if (isDirectPlaying) {
            mag =
              0.38 +
              0.32 * Math.sin(phase * 2.4 + i * 0.35) +
              0.18 * Math.cos(phase * 3.8 - i * 0.5);
          } else {
            mag = 0.16 + 0.1 * Math.sin(phase * 2 + i * 0.45);
          }

          const r1 = baseR;
          const r2 = baseR + 4 + Math.max(0.05, mag) * maxExtend;
          ctx.strokeStyle = i % 2 === 0 ? curPalette.primary : curPalette.secondary;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
          ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(2, baseR - 2), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const midY = h / 2;
        const points = 72;

        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const x = (i / points) * w;
          let amp = 0;
          if (hasLiveSignal) {
            const idx = Math.floor((i / points) * 512);
            amp = ((waveData[idx] - 128) / 128) * (h * 0.34);
          } else if (isDirectPlaying) {
            amp =
              (Math.sin(phase * 2.4 + i * 0.25) * 0.65 + Math.cos(phase * 4.1 - i * 0.15) * 0.35) *
              (h * 0.28);
          } else {
            amp = Math.sin(phase * 1.6 + i * 0.24) * (h * 0.12);
          }
          const env = Math.sin((i / points) * Math.PI);
          const y = midY + amp * env * 0.72 + Math.cos(phase + i * 0.15) * 4;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${curPalette.tertiaryRgb}, 0.48)`;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const x = (i / points) * w;
          let amp = 0;
          if (hasLiveSignal) {
            const idx = Math.floor((i / points) * 512);
            amp = ((waveData[idx] - 128) / 128) * (h * 0.44);
          } else if (isDirectPlaying) {
            amp =
              (Math.sin(phase * 3.1 + i * 0.22) * 0.6 + Math.sin(phase * 5.2 - i * 0.31) * 0.4) *
              (h * 0.36);
          } else {
            amp = Math.sin(phase * 2.1 + i * 0.2) * (h * 0.15);
          }
          const env = Math.sin((i / points) * Math.PI);
          const y = midY + amp * env;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3;
        ctx.shadowBlur = 14;
        ctx.shadowColor = curPalette.primary;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.restore();
    };

    const onVisibilityChange = () => {
      if (!document.hidden && rafId === 0) {
        rafId = requestAnimationFrame(render);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!document.hidden) {
      rafId = requestAnimationFrame(render);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
      }}
    />
  );
};
