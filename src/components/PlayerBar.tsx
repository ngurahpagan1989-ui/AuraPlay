import React from 'react';
import {
  ChevronUp,
  Film,
  Heart,
  ListMusic,
  Mic2,
  Minimize2,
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
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MediaViewMode, RepeatMode, SleepTimerState, Track } from '../types';
import { formatTime } from '../utils/lrcParser';
import { CoverArt } from './CoverArt';

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  mediaViewMode: MediaViewMode;
  isFavorite: boolean;
  eqActive: boolean;
  sidePanel: 'none' | 'queue' | 'lyrics' | 'info';
  sleepTimer: SleepTimerState;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onCyclePlaybackRate: () => void;
  onToggleMediaViewMode: () => void;
  onToggleFavorite: () => void;
  onToggleSidePanel: (panel: 'queue' | 'lyrics' | 'info') => void;
  onOpenEq: () => void;
  onOpenSleepTimer: () => void;
  onEnterMiniPlayer: () => void;
  onOpenFullscreen: () => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  track,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  playbackRate,
  mediaViewMode,
  isFavorite,
  eqActive,
  sidePanel,
  sleepTimer,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onCyclePlaybackRate,
  onToggleMediaViewMode,
  onToggleFavorite,
  onToggleSidePanel,
  onOpenEq,
  onOpenSleepTimer,
  onEnterMiniPlayer,
  onOpenFullscreen,
}) => {
  const safeDuration = duration > 0 ? duration : track?.duration || 0;
  const progressPct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;
  const volPct = muted ? 0 : Math.round(volume * 100);
  const isVideoTrack = track?.mediaType === 'video';

  return (
    <footer className="ytm-player-bar glass-strong">
      {/* Iconic YouTube Music Full-Width Top Edge Scrubber */}
      <div className="ytm-top-scrubber-wrap">
        <input
          type="range"
          min={0}
          max={safeDuration || 1}
          step={0.1}
          value={Math.min(currentTime, safeDuration || 1)}
          onChange={(e) => onSeek(parseFloat(e.target.value))}
          className="ytm-top-scrubber"
          disabled={!track}
          aria-label="Posisi putar"
          style={{
            background: `linear-gradient(90deg, var(--accent-primary) 0%, var(--accent-secondary) ${progressPct}%, rgba(255,255,255,0.14) ${progressPct}%)`,
          }}
        />
      </div>

      <div className="ytm-bar-grid">
        {/* Left: Transport Controls + Timecode (YouTube Music Desktop Layout) */}
        <div className="ytm-bar-left">
          <button
            className="icon-btn hide-xs"
            onClick={onPrev}
            title="Sebelumnya (Shift+←)"
            aria-label="Sebelumnya"
          >
            <SkipBack size={18} fill="currentColor" />
          </button>
          <button
            className="play-btn-main"
            onClick={onTogglePlay}
            title="Putar / Jeda (Space)"
            aria-label={isPlaying ? 'Jeda' : 'Putar'}
          >
            {isPlaying ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>
          <button
            className="icon-btn"
            onClick={onNext}
            title="Berikutnya (Shift+→)"
            aria-label="Berikutnya"
          >
            <SkipForward size={18} fill="currentColor" />
          </button>
          <span className="ytm-bar-time hide-md">
            {formatTime(currentTime)} / {formatTime(safeDuration)}
          </span>
        </div>

        {/* Center: Media Artwork / Video Thumb + Title/Artist + Like */}
        <div className="ytm-bar-center" onClick={() => track && onOpenFullscreen()}>
          {track ? (
            <>
              <div className={`ytm-bar-thumb ${isVideoTrack ? 'wide' : ''}`}>
                <CoverArt
                  src={track.coverArt}
                  alt={track.title}
                  size="100%"
                  radius={9}
                  palette={track.palette}
                  spin={!isVideoTrack && isPlaying}
                />
              </div>
              <div className="track-text" style={{ minWidth: 0, flex: 1 }}>
                <div className="track-title-line">
                  <span className="track-title" style={{ fontSize: 13.5 }}>
                    {track.title}
                  </span>
                  {isVideoTrack && <span className="mp4-tag">MP4</span>}
                </div>
                <span className="track-artist" style={{ fontSize: 12 }}>
                  {track.artist}
                </span>
              </div>
              <button
                className={`track-action-btn ${isFavorite ? 'liked' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite();
                }}
                title={isFavorite ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
              >
                <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <CoverArt alt="Belum ada media" size={44} radius={10} />
              <div className="track-text">
                <span className="track-title" style={{ color: 'var(--text-secondary)' }}>
                  Belum ada lagu / video diputar
                </span>
                <span className="track-artist" style={{ color: 'var(--text-muted)' }}>
                  Pilih file MP3, MP4, atau lagu demo
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right: YT Music Controls, Volume, EQ, Timer, Mini & Expand Caret */}
        <div className="ytm-bar-right">
          {isVideoTrack && (
            <button
              className={`chip-pill hide-md ${mediaViewMode === 'video' ? 'active' : ''}`}
              onClick={onToggleMediaViewMode}
              title="Ganti tampilan Lagu / Video (V)"
              style={{ padding: '4px 9px', fontSize: 11 }}
            >
              {mediaViewMode === 'video' ? <Film size={12} /> : <Music2 size={12} />}
              {mediaViewMode === 'video' ? 'Video' : 'Lagu'}
            </button>
          )}

          <div className="volume-box hide-lg">
            <button
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              onClick={onToggleMute}
              title="Mute / Unmute (M)"
              aria-label="Volume"
            >
              {muted || volume === 0 ? (
                <VolumeX size={16} />
              ) : volume < 0.5 ? (
                <Volume1 size={16} />
              ) : (
                <Volume2 size={16} />
              )}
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
          </div>

          <button
            className={`icon-btn hide-md ${shuffle ? 'active' : ''}`}
            onClick={onToggleShuffle}
            title="Acak / Shuffle (S)"
            aria-label="Shuffle"
          >
            <Shuffle size={15} />
          </button>

          <button
            className={`icon-btn hide-md ${repeat !== 'off' ? 'active' : ''}`}
            onClick={onCycleRepeat}
            title="Mode Ulang (R)"
            aria-label="Repeat"
          >
            {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>

          <button
            className={`speed-pill hide-lg ${playbackRate !== 1 ? 'active' : ''}`}
            onClick={onCyclePlaybackRate}
            title="Kecepatan putar"
          >
            {playbackRate}x
          </button>

          <button
            className={`icon-btn hide-md ${sidePanel === 'lyrics' ? 'active' : ''}`}
            onClick={() => onToggleSidePanel('lyrics')}
            title="Lirik Sinkron (L)"
            aria-label="Lirik"
          >
            <Mic2 size={15} />
          </button>

          <button
            className={`icon-btn hide-md ${sidePanel === 'queue' ? 'active' : ''}`}
            onClick={() => onToggleSidePanel('queue')}
            title="Berikutnya / Antrean (Q)"
            aria-label="Antrean"
          >
            <ListMusic size={15} />
          </button>

          <button
            className={`icon-btn hide-md ${eqActive ? 'active' : ''}`}
            onClick={onOpenEq}
            title="Equalizer 10-Band (E)"
            aria-label="Equalizer"
          >
            <SlidersHorizontal size={15} />
          </button>

          <button
            className={`icon-btn hide-md ${sleepTimer.active ? 'active' : ''}`}
            onClick={onOpenSleepTimer}
            title="Sleep Timer (T)"
            aria-label="Sleep Timer"
          >
            <Moon size={15} />
            {sleepTimer.active && (
              <span className="timer-badge">
                {sleepTimer.mode === 'end-of-track'
                  ? '1♪'
                  : `${Math.ceil(sleepTimer.remainingSec / 60)}m`}
              </span>
            )}
          </button>

          <button
            className="icon-btn hide-md"
            onClick={onEnterMiniPlayer}
            title="Mode Mini Player (P)"
            aria-label="Mini Player"
          >
            <Minimize2 size={15} />
          </button>

          {/* Iconic YouTube Music Expand Caret */}
          <button
            className="icon-btn ytm-expand-btn"
            onClick={onOpenFullscreen}
            title="Buka Layar YouTube Music (F)"
            aria-label="Perluas pemutar"
          >
            <ChevronUp size={20} />
          </button>
        </div>
      </div>
    </footer>
  );
};
