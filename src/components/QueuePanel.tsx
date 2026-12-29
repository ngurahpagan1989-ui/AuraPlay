import React, { useState } from 'react';
import { GripVertical, ListMusic, Play, Trash2, X } from 'lucide-react';
import type { Track } from '../types';
import { formatTime } from '../utils/lrcParser';
import { CoverArt } from './CoverArt';

interface QueuePanelProps {
  currentTrack: Track | null;
  isPlaying: boolean;
  priorityQueue: Track[];
  upNextTracks: Track[];
  onPlayTrack: (track: Track) => void;
  onRemovePriorityAt: (index: number) => void;
  onReorderPriority: (fromIdx: number, toIdx: number) => void;
  onClearPriority: () => void;
}

export const QueuePanel: React.FC<QueuePanelProps> = ({
  currentTrack,
  isPlaying,
  priorityQueue,
  upNextTracks,
  onPlayTrack,
  onRemovePriorityAt,
  onReorderPriority,
  onClearPriority,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {currentTrack && (
        <div>
          <div className="nav-section-label" style={{ padding: '0 0 8px' }}>
            Sedang Diputar
          </div>
          <div
            className="track-row playing"
            style={{
              gridTemplateColumns: 'minmax(0, 1fr) auto',
              padding: '8px 10px',
              cursor: 'default',
            }}
          >
            <div className="track-main">
              <CoverArt
                src={currentTrack.coverArt}
                alt={currentTrack.title}
                size={40}
                radius={9}
                palette={currentTrack.palette}
              />
              <div className="track-text">
                <span className="track-title">{currentTrack.title}</span>
                <span className="track-artist">{currentTrack.artist}</span>
              </div>
            </div>
            {isPlaying && (
              <div className="eq-bars-mini">
                <span />
                <span />
                <span />
              </div>
            )}
          </div>
        </div>
      )}

      <div>
        <div className="nav-section-label" style={{ padding: '0 0 8px' }}>
          <span>Antrean Prioritas ({priorityQueue.length})</span>
          {priorityQueue.length > 0 && (
            <button
              className="chip-pill"
              style={{ padding: '2px 8px', fontSize: 10.5 }}
              onClick={onClearPriority}
            >
              <Trash2 size={11} /> Kosongkan
            </button>
          )}
        </div>

        {priorityQueue.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 2px' }}>
            Belum ada lagu di antrean prioritas. Klik tombol <strong>+ Antrean</strong> pada lagu mana saja.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {priorityQueue.map((trk, idx) => (
              <div
                key={`${trk.id}-${idx}`}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) {
                    onReorderPriority(dragIdx, idx);
                  }
                  setDragIdx(null);
                }}
                onDragEnd={() => setDragIdx(null)}
                className={`track-row ${dragIdx === idx ? 'dragging' : ''}`}
                style={{
                  gridTemplateColumns: '16px minmax(0, 1fr) auto',
                  gap: 8,
                  padding: '6px 8px',
                }}
                onClick={() => {
                  onRemovePriorityAt(idx);
                  onPlayTrack(trk);
                }}
              >
                <GripVertical size={13} style={{ color: 'var(--text-muted)', cursor: 'grab' }} />
                <div className="track-main" style={{ gap: 9 }}>
                  <CoverArt src={trk.coverArt} alt={trk.title} size={34} radius={8} palette={trk.palette} />
                  <div className="track-text">
                    <span className="track-title" style={{ fontSize: 12.5 }}>
                      {trk.title}
                    </span>
                    <span className="track-artist" style={{ fontSize: 11 }}>
                      {trk.artist}
                    </span>
                  </div>
                </div>
                <button
                  className="track-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemovePriorityAt(idx);
                  }}
                  title="Hapus dari antrean"
                  aria-label="Hapus dari antrean"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="nav-section-label" style={{ padding: '0 0 8px' }}>
          Berikutnya ({upNextTracks.length})
        </div>
        {upNextTracks.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 2px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ListMusic size={14} /> Tidak ada lagu berikutnya di daftar ini.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {upNextTracks.slice(0, 20).map((trk, idx) => (
              <div
                key={`${trk.id}-${idx}`}
                className="track-row"
                style={{
                  gridTemplateColumns: 'minmax(0, 1fr) auto',
                  gap: 8,
                  padding: '6px 8px',
                }}
                onClick={() => onPlayTrack(trk)}
              >
                <div className="track-main" style={{ gap: 9 }}>
                  <CoverArt src={trk.coverArt} alt={trk.title} size={34} radius={8} palette={trk.palette} />
                  <div className="track-text">
                    <span className="track-title" style={{ fontSize: 12.5 }}>
                      {trk.title}
                    </span>
                    <span className="track-artist" style={{ fontSize: 11 }}>
                      {trk.artist}
                    </span>
                  </div>
                </div>
                <span className="track-duration" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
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
