import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  FileText,
  FolderOpen,
  GripVertical,
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  Loader2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  SearchX,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Playlist, Track } from '../types';
import { formatTime } from '../utils/lrcParser';
import { CoverArt } from './CoverArt';

interface TrackListProps {
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  playlists: Playlist[];
  activePlaylistId: string | null;
  canReorder: boolean;
  emptyTitle: string;
  emptySubtitle: string;
  showImportCtas?: boolean;
  showDemoCta?: boolean;
  isSearchActive?: boolean;
  downloadingTrackId?: string | null;
  onClearSearch?: () => void;
  onPlayTrack: (track: Track) => void;
  onTogglePlayPause: () => void;
  onToggleFavorite: (trackId: string) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveFromPlaylist?: (playlistId: string, trackId: string) => void;
  onReorderTracks?: (fromIdx: number, toIdx: number) => void;
  onOpenLyricsForTrack: (track: Track) => void;
  onSaveTrackOffline?: (track: Track) => void;
  onRemoveTrackOffline?: (track: Track) => void;
  onDeleteTrack: (trackId: string) => void;
  onPickFiles: () => void;
  onPickFolder: () => void;
  onOpenCloud?: () => void;
  onLoadDemo: () => void;
}

export const TrackList: React.FC<TrackListProps> = ({
  tracks,
  currentTrackId,
  isPlaying,
  favoriteIds,
  playlists,
  activePlaylistId,
  canReorder,
  emptyTitle,
  emptySubtitle,
  showImportCtas = false,
  showDemoCta = false,
  isSearchActive = false,
  downloadingTrackId = null,
  onClearSearch,
  onPlayTrack,
  onTogglePlayPause,
  onToggleFavorite,
  onPlayNext,
  onAddToQueue,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onReorderTracks,
  onOpenLyricsForTrack,
  onSaveTrackOffline,
  onRemoveTrackOffline,
  onDeleteTrack,
  onPickFiles,
  onPickFolder,
  onOpenCloud,
  onLoadDemo,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuState, setMenuState] = useState<{
    track: Track;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      setMenuState(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuState(null);
      }
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuState]);

  const openMenu = (e: React.MouseEvent, track: Track) => {
    e.stopPropagation();
    const menuW = 232;
    const estimatedItems = 6 + (playlists.length > 0 ? playlists.length + 1 : 0) + (activePlaylistId ? 1 : 0);
    const menuH = Math.min(window.innerHeight - 24, estimatedItems * 36 + 24);
    const x = Math.min(window.innerWidth - menuW - 12, Math.max(12, e.clientX - menuW + 24));
    const y = Math.min(window.innerHeight - menuH - 12, Math.max(12, e.clientY + 6));
    setMenuState({ track, x, y });
  };

  if (tracks.length === 0) {
    if (isSearchActive) {
      return (
        <div className="empty-state">
          <div className="empty-icon-wrap">
            <SearchX size={28} />
          </div>
          <h3>Tidak Ditemukan Hasil</h3>
          <p>Tidak ada judul, artis, atau album yang cocok dengan kata kunci pencarianmu.</p>
          {onClearSearch && (
            <div className="empty-cta-row">
              <button className="glass-btn glass-btn-accent" onClick={onClearSearch}>
                Hapus Pencarian
              </button>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="empty-state">
        <div className="empty-icon-wrap">
          <Music2 size={28} />
        </div>
        <h3>{emptyTitle}</h3>
        <p>{emptySubtitle}</p>
        {showImportCtas && (
          <div className="empty-cta-row">
            <button className="glass-btn glass-btn-accent" onClick={onPickFiles}>
              <Upload size={15} /> Pilih File MP3 / MP4
            </button>
            {onOpenCloud && (
              <button className="glass-btn" onClick={onOpenCloud}>
                <Cloud size={15} style={{ color: 'var(--accent-secondary)' }} /> Google Drive / URL
              </button>
            )}
            <button className="glass-btn" onClick={onPickFolder}>
              <FolderOpen size={15} /> Pilih Folder
            </button>
            {showDemoCta && (
              <button className="glass-btn" onClick={onLoadDemo}>
                <Sparkles size={15} style={{ color: 'var(--accent-secondary)' }} /> Coba 3 Lagu Demo
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="track-table-head">
        <span style={{ textAlign: 'center' }}>#</span>
        <span>Judul & Artis</span>
        <span className="col-album">Album</span>
        <span style={{ textAlign: 'right' }}>Durasi</span>
        <span style={{ textAlign: 'right' }}>Aksi</span>
      </div>

      <div className="track-list">
        {tracks.map((track, idx) => {
          const isCurrent = track.id === currentTrackId;
          const isLiked = favoriteIds.has(track.id);
          return (
            <div
              key={`${track.id}-${idx}`}
              draggable={canReorder}
              onDragStart={() => {
                if (canReorder) setDragIdx(idx);
              }}
              onDragOver={(e) => {
                if (!canReorder) return;
                e.preventDefault();
                if (overIdx !== idx) setOverIdx(idx);
              }}
              onDrop={() => {
                if (canReorder && dragIdx !== null && dragIdx !== idx && onReorderTracks) {
                  onReorderTracks(dragIdx, idx);
                }
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              className={`track-row ${isCurrent ? 'playing' : ''} ${
                dragIdx === idx ? 'dragging' : ''
              } ${overIdx === idx && dragIdx !== idx ? 'drag-over' : ''}`}
              onClick={() => {
                if (isCurrent) onTogglePlayPause();
                else onPlayTrack(track);
              }}
            >
              <div className="track-idx">
                {canReorder && (
                  <GripVertical
                    size={13}
                    style={{ color: 'var(--text-muted)', cursor: 'grab', flexShrink: 0 }}
                  />
                )}
                {isCurrent && isPlaying ? (
                  <div className="eq-bars-mini">
                    <span />
                    <span />
                    <span />
                  </div>
                ) : isCurrent ? (
                  <Pause size={13} style={{ color: 'var(--accent-primary)' }} />
                ) : (
                  <span>{idx + 1}</span>
                )}
              </div>

              <div className="track-main">
                <div className={`track-thumb-wrap ${track.mediaType === 'video' ? 'wide' : ''}`}>
                  <CoverArt
                    src={track.coverArt}
                    alt={track.title}
                    size="100%"
                    radius={9}
                    palette={track.palette}
                  />
                </div>
                <div className="track-text">
                  <div className="track-title-line">
                    <span className="track-title">{track.title}</span>
                    {track.mediaType === 'video' && (
                      <span className="mp4-tag" title="Video MP4">
                        MP4
                      </span>
                    )}
                    {track.sourceType === 'gdrive' && (
                      <span className="cloud-tag" title="Streaming dari Google Drive">
                        DRIVE
                      </span>
                    )}
                    {track.sourceType === 'url' && (
                      <span className="cloud-tag" title="Streaming dari URL Online">
                        ONLINE
                      </span>
                    )}
                    {track.isOfflineCached && (
                      <span className="offline-tag" title="Tersimpan offline di perangkat">
                        OFFLINE
                      </span>
                    )}
                    {track.lyrics && track.lyrics.trim().length > 0 && (
                      <span className="lrc-tag" title="Memiliki lirik">
                        LRC
                      </span>
                    )}
                    {track.isDemo && (
                      <span
                        className="lrc-tag"
                        style={{
                          background: 'rgba(var(--accent-primary-rgb), 0.22)',
                          borderColor: 'rgba(var(--accent-primary-rgb), 0.4)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        DEMO
                      </span>
                    )}
                  </div>
                  <span className="track-artist">{track.artist}</span>
                </div>
              </div>

              <div className="track-album">{track.album || 'Single'}</div>

              <div className="track-duration">{formatTime(track.duration)}</div>

              <div className="track-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  className={`track-action-btn ${isLiked ? 'liked' : ''}`}
                  onClick={() => onToggleFavorite(track.id)}
                  title={isLiked ? 'Hapus dari Favorit' : 'Tambah ke Favorit'}
                  aria-label={isLiked ? 'Hapus dari Favorit' : 'Tambah ke Favorit'}
                >
                  <Heart size={15} fill={isLiked ? 'currentColor' : 'none'} />
                </button>
                <button
                  className="track-action-btn"
                  onClick={() => onAddToQueue(track)}
                  title="Tambah ke Antrean"
                  aria-label="Tambah ke Antrean"
                >
                  <ListEnd size={15} />
                </button>
                <button
                  className="track-action-btn"
                  onClick={(e) => openMenu(e, track)}
                  title="Opsi lainnya"
                  aria-label="Opsi lainnya"
                >
                  <MoreHorizontal size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {menuState && (
        <div
          ref={menuRef}
          className="context-menu glass-strong"
          style={{ left: menuState.x, top: menuState.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="context-menu-item"
            onClick={() => {
              onPlayTrack(menuState.track);
              setMenuState(null);
            }}
          >
            <Play size={14} /> Putar Sekarang
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              onPlayNext(menuState.track);
              setMenuState(null);
            }}
          >
            <ListStart size={14} /> Putar Berikutnya (Play Next)
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              onAddToQueue(menuState.track);
              setMenuState(null);
            }}
          >
            <ListEnd size={14} /> Tambah ke Antrean
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              onOpenLyricsForTrack(menuState.track);
              setMenuState(null);
            }}
          >
            <FileText size={14} /> Lihat / Edit Lirik (.lrc)
          </button>

          {(menuState.track.sourceType === 'gdrive' || menuState.track.sourceType === 'url') && (
            <>
              {!menuState.track.isOfflineCached && onSaveTrackOffline && (
                <button
                  className="context-menu-item"
                  disabled={downloadingTrackId === menuState.track.id}
                  onClick={() => {
                    onSaveTrackOffline(menuState.track);
                    setMenuState(null);
                  }}
                >
                  {downloadingTrackId === menuState.track.id ? (
                    <Loader2 size={14} className="spin-anim" />
                  ) : (
                    <Download size={14} />
                  )}
                  Simpan Offline ke Perangkat
                </button>
              )}
              {menuState.track.isOfflineCached && onRemoveTrackOffline && (
                <button
                  className="context-menu-item"
                  onClick={() => {
                    onRemoveTrackOffline(menuState.track);
                    setMenuState(null);
                  }}
                >
                  <Cloud size={14} /> Hapus Unduhan Offline
                </button>
              )}
            </>
          )}

          {playlists.length > 0 && (
            <>
              <div className="context-menu-divider" />
              <div className="context-menu-label">Tambah ke Playlist</div>
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  className="context-menu-item"
                  onClick={() => {
                    onAddToPlaylist(pl.id, menuState.track.id);
                    setMenuState(null);
                  }}
                >
                  <ListPlus size={14} /> {pl.name}
                </button>
              ))}
            </>
          )}

          <div className="context-menu-divider" />
          {activePlaylistId && onRemoveFromPlaylist && (
            <button
              className="context-menu-item danger"
              onClick={() => {
                onRemoveFromPlaylist(activePlaylistId, menuState.track.id);
                setMenuState(null);
              }}
            >
              <Trash2 size={14} /> Hapus dari Playlist Ini
            </button>
          )}
          <button
            className="context-menu-item danger"
            onClick={() => {
              onDeleteTrack(menuState.track.id);
              setMenuState(null);
            }}
          >
            <Trash2 size={14} /> Hapus dari Pustaka
          </button>
        </div>
      )}
    </>
  );
};
