import React from 'react';
import { Cloud, Download, Film, HardDrive, Loader2, Music2, Play, Sparkles } from 'lucide-react';
import type { Track } from '../types';
import { formatFileSize, formatTime } from '../utils/lrcParser';
import { getFileExtension } from '../utils/metadata';
import { CoverArt } from './CoverArt';

interface MediaInfoPanelProps {
  currentTrack: Track | null;
  allTracks: Track[];
  downloadingTrackId?: string | null;
  onPlayTrack: (track: Track) => void;
  onSaveTrackOffline?: (track: Track) => void;
  onRemoveTrackOffline?: (track: Track) => void;
}

export const MediaInfoPanel: React.FC<MediaInfoPanelProps> = ({
  currentTrack,
  allTracks,
  downloadingTrackId = null,
  onPlayTrack,
  onSaveTrackOffline,
  onRemoveTrackOffline,
}) => {
  if (!currentTrack) {
    return (
      <div className="empty-state" style={{ margin: '12px 0', padding: '24px 16px' }}>
        <Sparkles size={26} style={{ color: 'var(--text-muted)' }} />
        <p>Putar lagu MP3 atau video MP4 untuk melihat detail media & rekomendasi terkait.</p>
      </div>
    );
  }

  const isVideo = currentTrack.mediaType === 'video';
  const ext = getFileExtension(currentTrack.fileName).toUpperCase();
  const formatLabel = isVideo ? `Video ${ext || 'MP4'}` : `Audio ${ext || 'MP3'}`;
  const related = allTracks
    .filter((t) => t.id !== currentTrack.id)
    .sort((a, b) => {
      const aSameArtist = a.artist.toLowerCase() === currentTrack.artist.toLowerCase() ? 1 : 0;
      const bSameArtist = b.artist.toLowerCase() === currentTrack.artist.toLowerCase() ? 1 : 0;
      if (aSameArtist !== bSameArtist) return bSameArtist - aSameArtist;
      const aSameType = a.mediaType === currentTrack.mediaType ? 1 : 0;
      const bSameType = b.mediaType === currentTrack.mediaType ? 1 : 0;
      return bSameType - aSameType;
    })
    .slice(0, 10);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="media-info-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <CoverArt
            src={currentTrack.coverArt}
            alt={currentTrack.title}
            size={54}
            radius={11}
            palette={currentTrack.palette}
          />
          <div className="track-text" style={{ flex: 1 }}>
            <span className="track-title" style={{ fontSize: 14 }}>
              {currentTrack.title}
            </span>
            <span className="track-artist">{currentTrack.artist}</span>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{currentTrack.album}</span>
          </div>
        </div>

        <div className="media-meta-grid">
          <div className="media-meta-pill">
            {isVideo ? <Film size={13} /> : <Music2 size={13} />}
            <span>{formatLabel}</span>
          </div>
          {(currentTrack.sourceType === 'gdrive' || currentTrack.sourceType === 'url') && (
            <div className="media-meta-pill">
              <Cloud size={12} style={{ color: 'var(--accent-secondary)' }} />
              <span>
                {currentTrack.sourceType === 'gdrive' ? 'Google Drive' : 'URL Online'}
                {currentTrack.isOfflineCached ? ' (Offline)' : ' (Stream)'}
              </span>
            </div>
          )}
          {isVideo && currentTrack.videoWidth && currentTrack.videoHeight && (
            <div className="media-meta-pill">
              <span>
                {currentTrack.videoWidth}×{currentTrack.videoHeight}
              </span>
            </div>
          )}
          <div className="media-meta-pill">
            <span>Durasi {formatTime(currentTrack.duration)}</span>
          </div>
          {currentTrack.fileSize && (
            <div className="media-meta-pill">
              <HardDrive size={12} />
              <span>{formatFileSize(currentTrack.fileSize)}</span>
            </div>
          )}
        </div>

        <div
          style={{
            fontSize: 11,
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-mono)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={currentTrack.fileName}
        >
          {currentTrack.fileName}
        </div>

        {(currentTrack.sourceType === 'gdrive' || currentTrack.sourceType === 'url') && (
          <div>
            {!currentTrack.isOfflineCached && onSaveTrackOffline ? (
              <button
                className="glass-btn"
                style={{ width: '100%', padding: '7px 11px', fontSize: 12 }}
                disabled={downloadingTrackId === currentTrack.id}
                onClick={() => onSaveTrackOffline(currentTrack)}
              >
                {downloadingTrackId === currentTrack.id ? (
                  <>
                    <Loader2 size={13} className="spin-anim" /> Mengunduh untuk Offline...
                  </>
                ) : (
                  <>
                    <Download size={13} /> Simpan Offline ke Perangkat
                  </>
                )}
              </button>
            ) : currentTrack.isOfflineCached && onRemoveTrackOffline ? (
              <button
                className="glass-btn"
                style={{ width: '100%', padding: '7px 11px', fontSize: 12 }}
                onClick={() => onRemoveTrackOffline(currentTrack)}
              >
                <Cloud size={13} /> Tersimpan Offline (Klik untuk Hapus File Lokal)
              </button>
            ) : null}
          </div>
        )}
      </div>

      <div>
        <div className="nav-section-label" style={{ padding: '0 0 8px' }}>
          Terkait di Pustakamu ({related.length})
        </div>
        {related.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Tambahkan lebih banyak MP3 atau MP4 untuk melihat daftar terkait di sini.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {related.map((trk) => (
              <div
                key={trk.id}
                className="track-row"
                style={{
                  gridTemplateColumns: 'minmax(0, 1fr) auto',
                  gap: 8,
                  padding: '6px 8px',
                }}
                onClick={() => onPlayTrack(trk)}
              >
                <div className="track-main" style={{ gap: 9 }}>
                  <CoverArt src={trk.coverArt} alt={trk.title} size={36} radius={8} palette={trk.palette} />
                  <div className="track-text">
                    <div className="track-title-line">
                      <span className="track-title" style={{ fontSize: 12.5 }}>
                        {trk.title}
                      </span>
                      {trk.mediaType === 'video' && <span className="mp4-tag">MP4</span>}
                    </div>
                    <span className="track-artist" style={{ fontSize: 11 }}>
                      {trk.artist}
                    </span>
                  </div>
                </div>
                <span
                  className="track-duration"
                  style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <Play size={10} /> {formatTime(trk.duration)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
