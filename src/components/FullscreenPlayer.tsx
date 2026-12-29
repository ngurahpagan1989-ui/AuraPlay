import React, { useState } from 'react';
import {
  ChevronDown,
  Film,
  Heart,
  Info,
  ListMusic,
  Mic2,
  Moon,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  ShieldCheck,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import type { MediaViewMode, RepeatMode, SleepTimerState, Track, VisualizerMode } from '../types';
import { formatTime } from '../utils/lrcParser';
import { CoverArt } from './CoverArt';
import { LyricsPanel } from './LyricsPanel';
import { MediaInfoPanel } from './MediaInfoPanel';
import { QueuePanel } from './QueuePanel';
import { VideoSurface } from './VideoSurface';
import { Visualizer } from './Visualizer';

interface FullscreenPlayerProps {
  track: Track | null;
  allTracks: Track[];
  priorityQueue: Track[];
  upNextTracks: Track[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  visualizerMode: VisualizerMode;
  mediaViewMode: MediaViewMode;
  backgroundSafeMode: boolean;
  isFavorite: boolean;
  sleepTimer: SleepTimerState;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onCyclePlaybackRate: () => void;
  onChangeVisualizerMode: (mode: VisualizerMode) => void;
  onChangeMediaViewMode: (mode: MediaViewMode) => void;
  onToggleFavorite: () => void;
  onOpenEq: () => void;
  onOpenSleepTimer: () => void;
  onOpenInstall: () => void;
  onSaveLyrics: (trackId: string, lyrics: string) => void;
  onPlayTrack: (track: Track) => void;
  onRemovePriorityAt: (idx: number) => void;
  onReorderPriority: (from: number, to: number) => void;
  onClearPriority: () => void;
  onPickFiles: () => void;
  downloadingTrackId?: string | null;
  onSaveTrackOffline?: (track: Track) => void;
  onRemoveTrackOffline?: (track: Track) => void;
}

export const FullscreenPlayer: React.FC<FullscreenPlayerProps> = ({
  track,
  allTracks,
  priorityQueue,
  upNextTracks,
  isPlaying,
  currentTime,
  duration,
  shuffle,
  repeat,
  playbackRate,
  visualizerMode,
  mediaViewMode,
  backgroundSafeMode,
  isFavorite,
  sleepTimer,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onCyclePlaybackRate,
  onChangeVisualizerMode,
  onChangeMediaViewMode,
  onToggleFavorite,
  onOpenEq,
  onOpenSleepTimer,
  onOpenInstall,
  onSaveLyrics,
  onPlayTrack,
  onRemovePriorityAt,
  onReorderPriority,
  onClearPriority,
  onPickFiles,
  downloadingTrackId = null,
  onSaveTrackOffline,
  onRemoveTrackOffline,
}) => {
  const [rightTab, setRightTab] = useState<'upnext' | 'lyrics' | 'info'>('upnext');
  const safeDur = duration > 0 ? duration : track?.duration || 0;
  const pct = safeDur > 0 ? Math.min(100, (currentTime / safeDur) * 100) : 0;
  const isVideoTrack = track?.mediaType === 'video';

  return (
    <div className="fullscreen-overlay">
      {/* YouTube Music Style Top Bar with Centered Song / Video Switcher */}
      <div className="fullscreen-top">
        <button className="glass-btn" onClick={onClose} title="Tutup tampilan penuh (Esc)">
          <ChevronDown size={17} /> <span className="hide-xs">Pustaka</span>
        </button>

        {/* Iconic YouTube Music Segmented Switcher */}
        <div className="ytm-mode-switch" role="tablist" aria-label="Pilih mode Lagu atau Video">
          <button
            role="tab"
            aria-selected={mediaViewMode === 'song'}
            className={`ytm-mode-pill ${mediaViewMode === 'song' ? 'active' : ''}`}
            onClick={() => onChangeMediaViewMode('song')}
          >
            <Music2 size={13} /> Lagu
          </button>
          <button
            role="tab"
            aria-selected={mediaViewMode === 'video'}
            className={`ytm-mode-pill ${mediaViewMode === 'video' ? 'active' : ''}`}
            onClick={() => onChangeMediaViewMode('video')}
          >
            <Film size={13} /> Video
            {isVideoTrack && <span className="ytm-dot-indicator" />}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            className={`chip-pill hide-xs ${backgroundSafeMode ? 'active' : ''}`}
            onClick={onOpenInstall}
            title="Mode Layar Mati Stabil"
          >
            <ShieldCheck size={12} /> {backgroundSafeMode ? 'Layar Mati' : 'Studio'}
          </button>
          <button
            className={`chip-pill hide-xs ${playbackRate !== 1 ? 'active' : ''}`}
            onClick={onCyclePlaybackRate}
          >
            {playbackRate}x
          </button>
          <button className="icon-btn" onClick={onOpenEq} title="Equalizer (E)" aria-label="Equalizer">
            <SlidersHorizontal size={16} />
          </button>
          <button
            className={`icon-btn ${sleepTimer.active ? 'active' : ''}`}
            onClick={onOpenSleepTimer}
            title="Sleep Timer (T)"
            aria-label="Sleep Timer"
          >
            <Moon size={16} />
          </button>
        </div>
      </div>

      {/* Main Split Grid: Left = Video/Art Stage, Right = YT Music 3-Tab Panel */}
      <div className="fullscreen-grid">
        <div className="fullscreen-left">
          {mediaViewMode === 'video' ? (
            <div className="fullscreen-video-stage">
              <VideoSurface
                track={track}
                isPlaying={isPlaying}
                visualizerMode={visualizerMode}
                onTogglePlay={onTogglePlay}
                onPickFiles={onPickFiles}
              />
            </div>
          ) : (
            <>
              <div className={`fullscreen-cover-stage ${isPlaying ? 'playing' : ''}`}>
                <CoverArt
                  src={track?.coverArt}
                  alt={track?.title || 'Now Playing'}
                  size="100%"
                  radius={26}
                  palette={track?.palette}
                  spin={isPlaying}
                />
              </div>

              <div className="fullscreen-viz-wrap">
                <div className="viz-mode-switcher">
                  {(['bars', 'radial', 'wave'] as VisualizerMode[]).map((m) => (
                    <button
                      key={m}
                      className={`viz-mode-btn ${visualizerMode === m ? 'active' : ''}`}
                      onClick={() => onChangeVisualizerMode(m)}
                    >
                      {m === 'bars' ? 'Spektrum' : m === 'radial' ? 'Radial' : 'Gelombang'}
                    </button>
                  ))}
                </div>
                <Visualizer mode={visualizerMode} isPlaying={isPlaying} palette={track?.palette} />
              </div>
            </>
          )}

          {/* Track Metadata & Controls */}
          <div style={{ textAlign: 'center', maxWidth: 560, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9 }}>
              {isVideoTrack && <span className="mp4-tag">MP4</span>}
              <h1
                style={{
                  margin: 0,
                  fontSize: 23,
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {track ? track.title : 'Belum ada media'}
              </h1>
              {track && (
                <button
                  className={`track-action-btn ${isFavorite ? 'liked' : ''}`}
                  onClick={onToggleFavorite}
                  title={isFavorite ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
                  aria-label={isFavorite ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
                >
                  <Heart size={19} fill={isFavorite ? 'currentColor' : 'none'} />
                </button>
              )}
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 3 }}>
              {track ? `${track.artist} • ${track.album}` : 'Tambahkan file MP3 atau MP4'}
            </div>
          </div>

          <div className="progress-row" style={{ maxWidth: 560 }}>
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

          <div className="transport-controls" style={{ gap: 16 }}>
            <button
              className={`icon-btn ${shuffle ? 'active' : ''}`}
              onClick={onToggleShuffle}
              title="Acak / Shuffle (S)"
              aria-label="Shuffle"
            >
              <Shuffle size={18} />
            </button>
            <button
              className="icon-btn"
              onClick={onPrev}
              title="Sebelumnya (Shift+←)"
              aria-label="Sebelumnya"
            >
              <SkipBack size={22} fill="currentColor" />
            </button>
            <button
              className="play-btn-main"
              style={{ width: 54, height: 54 }}
              onClick={onTogglePlay}
              title={isPlaying ? 'Jeda (Space)' : 'Putar (Space)'}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
            >
              {isPlaying ? (
                <Pause size={24} fill="currentColor" />
              ) : (
                <Play size={24} fill="currentColor" style={{ marginLeft: 3 }} />
              )}
            </button>
            <button
              className="icon-btn"
              onClick={onNext}
              title="Berikutnya (Shift+→)"
              aria-label="Berikutnya"
            >
              <SkipForward size={22} fill="currentColor" />
            </button>
            <button
              className={`icon-btn ${repeat !== 'off' ? 'active' : ''}`}
              onClick={onCycleRepeat}
              title="Mode Ulang (R)"
              aria-label="Mode Ulang"
            >
              {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
            </button>
          </div>
        </div>

        {/* YouTube Music Iconic 3-Tab Panel: Berikutnya | Lirik | Info */}
        <div className="fullscreen-lyrics-card glass-panel">
          <div className="ytm-panel-tabs">
            <button
              className={`ytm-panel-tab ${rightTab === 'upnext' ? 'active' : ''}`}
              onClick={() => setRightTab('upnext')}
            >
              <ListMusic size={14} /> Berikutnya
            </button>
            <button
              className={`ytm-panel-tab ${rightTab === 'lyrics' ? 'active' : ''}`}
              onClick={() => setRightTab('lyrics')}
            >
              <Mic2 size={14} /> Lirik
            </button>
            <button
              className={`ytm-panel-tab ${rightTab === 'info' ? 'active' : ''}`}
              onClick={() => setRightTab('info')}
            >
              <Info size={14} /> Info
            </button>
          </div>

          <div className="ytm-panel-body">
            {rightTab === 'upnext' ? (
              <QueuePanel
                currentTrack={track}
                isPlaying={isPlaying}
                priorityQueue={priorityQueue}
                upNextTracks={upNextTracks}
                onPlayTrack={onPlayTrack}
                onRemovePriorityAt={onRemovePriorityAt}
                onReorderPriority={onReorderPriority}
                onClearPriority={onClearPriority}
              />
            ) : rightTab === 'lyrics' ? (
              <LyricsPanel
                track={track}
                currentTime={currentTime}
                onSeek={onSeek}
                onSaveLyrics={onSaveLyrics}
                fullscreen
              />
            ) : (
              <MediaInfoPanel
                currentTrack={track}
                allTracks={allTracks}
                downloadingTrackId={downloadingTrackId}
                onPlayTrack={onPlayTrack}
                onSaveTrackOffline={onSaveTrackOffline}
                onRemoveTrackOffline={onRemoveTrackOffline}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
