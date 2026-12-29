import React from 'react';
import {
  Film,
  Heart,
  Maximize2,
  Moon,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  MediaViewMode,
  RepeatMode,
  SleepTimerState,
  Track,
  VisualizerMode,
} from '../types';
import { formatTime } from '../utils/lrcParser';
import { CoverArt } from './CoverArt';
import { VideoSurface } from './VideoSurface';
import { Visualizer } from './Visualizer';

interface MiniPlayerProps {
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  visualizerMode: VisualizerMode;
  mediaViewMode: MediaViewMode;
  isFavorite: boolean;
  sleepTimer: SleepTimerState;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onChangeMediaViewMode: (mode: MediaViewMode) => void;
  onToggleFavorite: () => void;
  onOpenEq: () => void;
  onOpenSleepTimer: () => void;
  onPickFiles: () => void;
  onExitMiniPlayer: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  track,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  visualizerMode,
  mediaViewMode,
  isFavorite,
  sleepTimer,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onChangeMediaViewMode,
  onToggleFavorite,
  onOpenEq,
  onOpenSleepTimer,
  onPickFiles,
  onExitMiniPlayer,
}) => {
  const safeDur = duration > 0 ? duration : track?.duration || 0;
  const pct = safeDur > 0 ? Math.min(100, (currentTime / safeDur) * 100) : 0;
  const volPct = muted ? 0 : Math.round(volume * 100);
  const isVideoTrack = track?.mediaType === 'video';

  return (
    <div className="mini-player-shell">
      <div className="mini-player-card glass-strong">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          {isVideoTrack ? (
            <div className="ytm-mode-switch compact">
              <button
                className={`ytm-mode-pill ${mediaViewMode === 'song' ? 'active' : ''}`}
                onClick={() => onChangeMediaViewMode('song')}
              >
                <Music2 size={11} /> Lagu
              </button>
              <button
                className={`ytm-mode-pill ${mediaViewMode === 'video' ? 'active' : ''}`}
                onClick={() => onChangeMediaViewMode('video')}
              >
                <Film size={11} /> Video
              </button>
            </div>
          ) : (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.09em',
                textTransform: 'uppercase',
                color: 'var(--accent-secondary)',
              }}
            >
              AuraPlay Mini
            </span>
          )}

          <div style={{ display: 'flex', gap: 4 }}>
            <button
              className={`icon-btn ${sleepTimer.active ? 'active' : ''}`}
              style={{ width: 30, height: 30 }}
              onClick={onOpenSleepTimer}
              title="Sleep Timer"
              aria-label="Sleep Timer"
            >
              <Moon size={14} />
            </button>
            <button
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              onClick={onOpenEq}
              title="Equalizer"
              aria-label="Equalizer"
            >
              <SlidersHorizontal size={14} />
            </button>
            <button
              className="glass-btn"
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={onExitMiniPlayer}
              title="Kembali ke tampilan penuh (P)"
            >
              <Maximize2 size={12} /> Perluas
            </button>
          </div>
        </div>

        {isVideoTrack && mediaViewMode === 'video' ? (
          <div className="mini-video-wrap">
            <VideoSurface
              track={track}
              isPlaying={isPlaying}
              visualizerMode={visualizerMode}
              compact
              onTogglePlay={onTogglePlay}
              onPickFiles={onPickFiles}
            />
          </div>
        ) : (
          <>
            <div className="mini-top-row">
              <CoverArt
                src={track?.coverArt}
                alt={track?.title || 'AuraPlay'}
                size={72}
                radius={16}
                palette={track?.palette}
                spin={isPlaying}
              />
              <div className="track-text" style={{ flex: 1 }}>
                <div className="track-title-line">
                  <span className="track-title" style={{ fontSize: 15.5, fontWeight: 700 }}>
                    {track ? track.title : 'Belum ada media'}
                  </span>
                  {isVideoTrack && <span className="mp4-tag">MP4</span>}
                </div>
                <span className="track-artist" style={{ fontSize: 13 }}>
                  {track ? track.artist : 'Perluas untuk memilih lagu / video'}
                </span>
                {track && (
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {track.album}
                  </span>
                )}
              </div>
              {track && (
                <button
                  className={`track-action-btn ${isFavorite ? 'liked' : ''}`}
                  onClick={onToggleFavorite}
                  title="Favorit"
                >
                  <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
                </button>
              )}
            </div>

            <div className="mini-viz-strip">
              <Visualizer mode="bars" isPlaying={isPlaying} palette={track?.palette} mini />
            </div>
          </>
        )}

        {isVideoTrack && mediaViewMode === 'video' && track && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div className="track-text" style={{ flex: 1 }}>
              <span className="track-title" style={{ fontSize: 14 }}>
                {track.title}
              </span>
              <span className="track-artist" style={{ fontSize: 12 }}>
                {track.artist}
              </span>
            </div>
            <button
              className={`track-action-btn ${isFavorite ? 'liked' : ''}`}
              onClick={onToggleFavorite}
              title="Favorit"
            >
              <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} />
            </button>
          </div>
        )}

        <div className="progress-row">
          <span className="time-code">{formatTime(currentTime)}</span>
          <input
            type="range"
            min={0}
            max={safeDur || 1}
            step={0.1}
            value={Math.min(currentTime, safeDur || 1)}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            className="range-slider"
            disabled={!track}
            aria-label="Posisi putar"
            style={{
              background: `linear-gradient(90deg, var(--accent-primary) 0%, var(--accent-secondary) ${pct}%, rgba(255,255,255,0.14) ${pct}%)`,
            }}
          />
          <span className="time-code">{formatTime(safeDur)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button
            className={`icon-btn ${shuffle ? 'active' : ''}`}
            onClick={onToggleShuffle}
            title="Shuffle"
            aria-label="Shuffle"
          >
            <Shuffle size={15} />
          </button>

          <div className="transport-controls">
            <button className="icon-btn" onClick={onPrev} title="Sebelumnya" aria-label="Sebelumnya">
              <SkipBack size={18} fill="currentColor" />
            </button>
            <button
              className="play-btn-main"
              onClick={onTogglePlay}
              title="Putar / Jeda"
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
            >
              {isPlaying ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
              )}
            </button>
            <button className="icon-btn" onClick={onNext} title="Berikutnya" aria-label="Berikutnya">
              <SkipForward size={18} fill="currentColor" />
            </button>
          </div>

          <button
            className={`icon-btn ${repeat !== 'off' ? 'active' : ''}`}
            onClick={onCycleRepeat}
            title="Repeat"
            aria-label="Mode Ulang"
          >
            {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={onToggleMute}
            title="Mute"
            aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
          >
            {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            className="range-slider"
            aria-label="Pengatur volume"
            style={{
              background: `linear-gradient(90deg, var(--accent-primary) 0%, var(--accent-secondary) ${volPct}%, rgba(255,255,255,0.14) ${volPct}%)`,
            }}
          />
          <span className="time-code">{volPct}%</span>
        </div>
      </div>
    </div>
  );
};
