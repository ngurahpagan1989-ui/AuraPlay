import React, { useEffect, useRef } from 'react';
import { Film, Maximize, Pause, PictureInPicture2, Play, Upload } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import type { Track, VisualizerMode } from '../types';
import { Visualizer } from './Visualizer';

interface VideoSurfaceProps {
  track: Track | null;
  isPlaying: boolean;
  visualizerMode: VisualizerMode;
  compact?: boolean;
  onTogglePlay: () => void;
  onPickFiles: () => void;
}

export const VideoSurface: React.FC<VideoSurfaceProps> = ({
  track,
  isPlaying,
  visualizerMode,
  compact = false,
  onTogglePlay,
  onPickFiles,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const isVideoTrack = track?.mediaType === 'video';
  const supportsPiP =
    typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);
  const showPosterOverlay = Boolean(
    isVideoTrack && track?.coverArt && !isPlaying && !audioEngine.hasLoadedSource()
  );

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !isVideoTrack) return;
    audioEngine.attachVideoHost(el);
    return () => {
      audioEngine.detachVideoHost(el);
    };
  }, [isVideoTrack, track?.id]);

  if (!isVideoTrack) {
    return (
      <div className={`video-stage-box audio-canvas-fallback ${compact ? 'compact' : ''}`}>
        <div className="video-audio-viz-bg">
          <Visualizer mode={visualizerMode} isPlaying={isPlaying} palette={track?.palette} />
        </div>
        <div className="video-audio-fallback-overlay">
          <Film size={compact ? 18 : 26} style={{ color: 'var(--accent-secondary)' }} />
          <div style={{ fontSize: compact ? 11.5 : 13.5, fontWeight: 700 }}>
            Track Audio (MP3) — Mode Visualisasi
          </div>
          {!compact && (
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 320 }}>
              Tambahkan file video <strong>.mp4</strong> untuk menonton video musik langsung di sini
              seperti YouTube Music.
            </div>
          )}
          <button
            className="glass-btn"
            style={{ padding: compact ? '4px 9px' : '7px 12px', fontSize: 11.5 }}
            onClick={(e) => {
              e.stopPropagation();
              onPickFiles();
            }}
          >
            <Upload size={12} /> Impor MP4
          </button>
        </div>
      </div>
    );
  }

  const resLabel =
    track.videoHeight && track.videoHeight >= 1080
      ? '1080p HD'
      : track.videoHeight && track.videoHeight >= 720
        ? '720p HD'
        : track.videoWidth && track.videoHeight
          ? `${track.videoWidth}×${track.videoHeight}`
          : 'MP4';

  return (
    <div
      className={`video-stage-box ${compact ? 'compact' : ''}`}
      onClick={onTogglePlay}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === 'Enter') {
          e.preventDefault();
          onTogglePlay();
        }
      }}
      title="Klik untuk Putar / Jeda video"
    >
      <div ref={hostRef} className="video-host-el" />

      {showPosterOverlay && track?.coverArt && (
        <img
          src={track.coverArt}
          alt={track.title}
          className="video-poster-overlay"
          draggable={false}
        />
      )}

      {/* Center play indicator when paused */}
      {!isPlaying && (
        <div className="video-center-badge">
          <Play size={compact ? 20 : 28} fill="currentColor" style={{ marginLeft: 3 }} />
        </div>
      )}

      {/* Subtle corner HUD */}
      <div className="video-hud" onClick={(e) => e.stopPropagation()}>
        <span className="video-res-pill">{resLabel}</span>
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            className="video-hud-btn"
            onClick={onTogglePlay}
            title={isPlaying ? 'Jeda' : 'Putar'}
            aria-label={isPlaying ? 'Jeda' : 'Putar'}
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
          </button>
          {supportsPiP && (
            <button
              className="video-hud-btn"
              onClick={() => void audioEngine.togglePictureInPicture()}
              title="Picture-in-Picture (Jendela Mengambang)"
              aria-label="Picture-in-Picture"
            >
              <PictureInPicture2 size={13} />
            </button>
          )}
          <button
            className="video-hud-btn"
            onClick={() => void audioEngine.requestVideoFullscreen()}
            title="Layar Penuh Video"
            aria-label="Layar Penuh Video"
          >
            <Maximize size={13} />
          </button>
        </div>
      </div>
    </div>
  );
};
