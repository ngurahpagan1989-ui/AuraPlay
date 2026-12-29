import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Edit3, FileText, Save, Upload, X } from 'lucide-react';
import type { Track } from '../types';
import { findActiveLyricIndex, formatLrcTimestamp, parseLrc } from '../utils/lrcParser';

interface LyricsPanelProps {
  track: Track | null;
  currentTime: number;
  onSeek: (time: number) => void;
  onSaveLyrics: (trackId: string, lyrics: string) => void;
  fullscreen?: boolean;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  track,
  currentTime,
  onSeek,
  onSaveLyrics,
  fullscreen = false,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const manualScrollUntilRef = useRef<number>(0);

  useEffect(() => {
    setEditing(false);
    setDraft(track?.lyrics || '');
  }, [track?.id]);

  const parsed = useMemo(() => parseLrc(track?.lyrics), [track?.lyrics]);
  lineRefs.current.length = parsed.lines.length;
  const activeIdx = useMemo(
    () => (parsed.synced ? findActiveLyricIndex(parsed.lines, currentTime) : -1),
    [parsed, currentTime]
  );

  // Smoothly keep active lyric line centered unless user recently scrolled manually
  useEffect(() => {
    if (!parsed.synced || activeIdx < 0 || editing) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    const el = lineRefs.current[activeIdx];
    const container = scrollRef.current;
    if (!el || !container) return;
    const elRect = el.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      (elRect.top - containerRect.top) -
      container.clientHeight / 2 +
      elRect.height / 2;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  }, [activeIdx, parsed.synced, editing]);

  const handleUploadLrc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !track) return;
    const text = await file.text();
    onSaveLyrics(track.id, text);
    setDraft(text);
    setEditing(false);
    e.target.value = '';
  };

  const handleInsertTimestamp = () => {
    const tag = formatLrcTimestamp(currentTime);
    setDraft((prev) => (prev ? `${prev}\n${tag}` : tag));
  };

  if (!track) {
    return (
      <div className="empty-state" style={{ margin: '12px 0', padding: '24px 16px' }}>
        <FileText size={28} style={{ color: 'var(--text-muted)' }} />
        <p>Putar lagu untuk melihat lirik sinkron (`.lrc`).</p>
      </div>
    );
  }

  return (
    <div className={`lyrics-container ${fullscreen ? 'fullscreen-lyrics' : ''}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".lrc,.txt"
        style={{ display: 'none' }}
        onChange={handleUploadLrc}
      />

      <div className="lyrics-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {parsed.synced ? (
            <span className="lrc-tag">LRC SINKRON</span>
          ) : parsed.plainLines.length > 0 ? (
            <span className="chip-pill" style={{ padding: '2px 8px', fontSize: 10.5 }}>
              TEKS BIASA
            </span>
          ) : (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Belum ada lirik</span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 5 }}>
          <button
            className="glass-btn"
            style={{ padding: '5px 9px', fontSize: 11.5 }}
            onClick={() => fileInputRef.current?.click()}
            title="Impor file .lrc"
          >
            <Upload size={13} /> .lrc
          </button>
          <button
            className="glass-btn"
            style={{ padding: '5px 9px', fontSize: 11.5 }}
            onClick={() => {
              setDraft(track.lyrics || '');
              setEditing((prev) => !prev);
            }}
          >
            {editing ? <X size={13} /> : <Edit3 size={13} />}
            {editing ? 'Batal' : 'Edit'}
          </button>
        </div>
      </div>

      {editing ? (
        <div className="lrc-editor">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <button
              className="chip-pill active"
              onClick={handleInsertTimestamp}
              title="Sisipkan waktu putar saat ini"
            >
              <Clock size={12} /> + Timestamp Saat Ini
            </button>
            <button
              className="glass-btn glass-btn-accent"
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() => {
                onSaveLyrics(track.id, draft);
                setEditing(false);
              }}
            >
              <Save size={13} /> Simpan Lirik
            </button>
          </div>
          <textarea
            className="lrc-textarea"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setEditing(false);
              }
            }}
            placeholder={`Contoh format LRC:\n[00:05.00]Baris lirik pertama...\n[00:10.50]Baris lirik kedua...`}
          />
        </div>
      ) : parsed.synced ? (
        <div
          ref={scrollRef}
          className="lyrics-scroll"
          onWheel={() => {
            manualScrollUntilRef.current = Date.now() + 3500;
          }}
          onTouchMove={() => {
            manualScrollUntilRef.current = Date.now() + 3500;
          }}
        >
          {parsed.lines.map((line, i) => {
            const isActive = i === activeIdx;
            const isPast = activeIdx >= 0 && i < activeIdx;
            return (
              <button
                key={`${line.time}-${i}`}
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
                className={`lyric-line synced-clickable ${isActive ? 'active' : isPast ? 'past' : ''}`}
                onClick={() => {
                  manualScrollUntilRef.current = 0;
                  onSeek(line.time);
                }}
                title="Klik untuk lompat ke baris ini"
              >
                {line.text}
              </button>
            );
          })}
        </div>
      ) : parsed.plainLines.length > 0 ? (
        <div className="lyrics-scroll">
          {parsed.plainLines.map((line, i) => (
            <div key={i} className="lyric-line" style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
              {line}
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state" style={{ margin: '12px 0', padding: '24px 16px' }}>
          <FileText size={28} style={{ color: 'var(--text-muted)' }} />
          <p>
            Lagu <strong>{track.title}</strong> belum memiliki lirik. Kamu bisa unggah file{' '}
            <code>.lrc</code> atau tulis manual.
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="glass-btn" onClick={() => fileInputRef.current?.click()}>
              <Upload size={14} /> Unggah .lrc
            </button>
            <button
              className="glass-btn glass-btn-accent"
              onClick={() => {
                setDraft('');
                setEditing(true);
              }}
            >
              <Edit3 size={14} /> Tulis Lirik
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
