import React, { useState } from 'react';
import {
  Check,
  Clock,
  Cloud,
  Film,
  FolderOpen,
  Heart,
  ListMusic,
  Music2,
  Pencil,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { NavView, Playlist } from '../types';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  totalTracks: number;
  cloudCount: number;
  videoCount: number;
  favoriteCount: number;
  recentCount: number;
  queueCount: number;
  playlists: Playlist[];
  onCreatePlaylist: (name: string) => void;
  onRenamePlaylist: (id: string, name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onPickFiles: () => void;
  onPickFolder: () => void;
  onOpenCloud: () => void;
  onLoadDemo: () => void;
  onOpenInstall: () => void;
  isInstalled: boolean;
  hasDemoTracks: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  totalTracks,
  cloudCount,
  videoCount,
  favoriteCount,
  recentCount,
  queueCount,
  playlists,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onPickFiles,
  onPickFolder,
  onOpenCloud,
  onLoadDemo,
  onOpenInstall,
  isInstalled,
  hasDemoTracks,
  mobileOpen,
  onCloseMobile,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setNewName('');
    setCreating(false);
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (renamingId && renameText.trim()) {
      onRenamePlaylist(renamingId, renameText.trim());
    }
    setRenamingId(null);
    setRenameText('');
  };

  const pickView = (v: NavView) => {
    onSelectView(v);
    onCloseMobile();
  };

  return (
    <aside className={`sidebar glass-panel ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="brand-header">
        <div className="brand-logo">
          <div className="brand-icon">
            <Music2 size={20} />
          </div>
          <div>
            <div className="brand-title">AuraPlay</div>
            <div className="brand-sub">MP3 & MP4 Music</div>
          </div>
        </div>
        <button
          className="icon-btn mobile-menu-btn"
          onClick={onCloseMobile}
          aria-label="Tutup menu"
        >
          <X size={18} />
        </button>
      </div>

      <div className="import-actions">
        <button className="glass-btn glass-btn-accent" onClick={onPickFiles} title="Tambah file MP3, MP4, atau LRC">
          <Upload size={14} /> MP3 / MP4
        </button>
        <button className="glass-btn" onClick={onPickFolder} title="Pilih seluruh folder musik & video">
          <FolderOpen size={14} /> Folder
        </button>
      </div>

      <button
        className="glass-btn cloud-import-btn"
        onClick={() => {
          onOpenCloud();
          onCloseMobile();
        }}
        title="Streaming musik & video dari Google Drive atau URL Online"
      >
        <Cloud size={15} style={{ color: 'var(--accent-secondary)' }} />
        <span>Google Drive / Online</span>
      </button>

      {!hasDemoTracks && (
        <button
          className="glass-btn"
          style={{
            width: '100%',
            fontSize: 12,
            padding: '7px 10px',
            borderColor: 'rgba(var(--accent-secondary-rgb), 0.35)',
            background: 'rgba(var(--accent-secondary-rgb), 0.1)',
          }}
          onClick={onLoadDemo}
        >
          <Sparkles size={13} style={{ color: 'var(--accent-secondary)' }} /> Muat 3 Lagu Demo
        </button>
      )}

      <div className="nav-section-label">Pustaka Musik</div>
      <nav className="nav-list">
        <button
          className={`nav-item ${activeView === 'library' ? 'active' : ''}`}
          onClick={() => pickView('library')}
        >
          <span className="nav-item-left">
            <Music2 size={16} />
            <span className="nav-item-name">Semua Media</span>
          </span>
          <span className="nav-badge">{totalTracks}</span>
        </button>

        <button
          className={`nav-item ${activeView === 'cloud' ? 'active' : ''}`}
          onClick={() => pickView('cloud')}
        >
          <span className="nav-item-left">
            <Cloud size={16} />
            <span className="nav-item-name">Google Drive & Online</span>
          </span>
          <span className="nav-badge">{cloudCount}</span>
        </button>

        <button
          className={`nav-item ${activeView === 'videos' ? 'active' : ''}`}
          onClick={() => pickView('videos')}
        >
          <span className="nav-item-left">
            <Film size={16} />
            <span className="nav-item-name">Video Musik (MP4)</span>
          </span>
          <span className="nav-badge">{videoCount}</span>
        </button>

        <button
          className={`nav-item ${activeView === 'favorites' ? 'active' : ''}`}
          onClick={() => pickView('favorites')}
        >
          <span className="nav-item-left">
            <Heart size={16} />
            <span className="nav-item-name">Lagu Favorit</span>
          </span>
          <span className="nav-badge">{favoriteCount}</span>
        </button>

        <button
          className={`nav-item ${activeView === 'recent' ? 'active' : ''}`}
          onClick={() => pickView('recent')}
        >
          <span className="nav-item-left">
            <Clock size={16} />
            <span className="nav-item-name">Baru Diputar</span>
          </span>
          <span className="nav-badge">{recentCount}</span>
        </button>

        <button
          className={`nav-item ${activeView === 'queue' ? 'active' : ''}`}
          onClick={() => pickView('queue')}
        >
          <span className="nav-item-left">
            <ListMusic size={16} />
            <span className="nav-item-name">Antrean Putar</span>
          </span>
          <span className="nav-badge">{queueCount}</span>
        </button>
      </nav>

      <div className="nav-section-label" style={{ marginTop: 4 }}>
        <span>Playlist Kamu</span>
        <button
          className="icon-btn"
          style={{ width: 24, height: 24 }}
          onClick={() => setCreating((v) => !v)}
          title="Buat playlist baru"
          aria-label="Buat playlist baru"
        >
          <Plus size={15} />
        </button>
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="inline-input-form">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setCreating(false);
                setNewName('');
              }
            }}
            placeholder="Nama playlist..."
            className="glass-input"
            style={{ padding: '6px 10px', fontSize: 12.5 }}
          />
          <button
            type="submit"
            className="glass-btn glass-btn-accent"
            style={{ padding: '6px 9px' }}
            aria-label="Simpan playlist"
          >
            <Check size={14} />
          </button>
        </form>
      )}

      <div className="playlist-scroll">
        {playlists.length === 0 ? (
          <div style={{ padding: '10px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
            Belum ada playlist. Klik <strong>+</strong> untuk membuat.
          </div>
        ) : (
          playlists.map((pl) => {
            const viewKey: NavView = `playlist:${pl.id}`;
            if (renamingId === pl.id) {
              return (
                <form key={pl.id} onSubmit={handleRenameSubmit} className="inline-input-form">
                  <input
                    autoFocus
                    value={renameText}
                    onChange={(e) => setRenameText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setRenamingId(null);
                        setRenameText('');
                      }
                    }}
                    className="glass-input"
                    style={{ padding: '6px 10px', fontSize: 12.5 }}
                    onBlur={() => setRenamingId(null)}
                  />
                  <button
                    type="submit"
                    className="glass-btn glass-btn-accent"
                    style={{ padding: '6px 9px' }}
                    onMouseDown={(e) => e.preventDefault()}
                    aria-label="Simpan nama playlist"
                  >
                    <Check size={14} />
                  </button>
                </form>
              );
            }

            return (
              <div key={pl.id} className="playlist-row">
                <button
                  className={`nav-item ${activeView === viewKey ? 'active' : ''}`}
                  onClick={() => pickView(viewKey)}
                >
                  <span className="nav-item-left">
                    <ListMusic size={15} />
                    <span className="nav-item-name">{pl.name}</span>
                  </span>
                  <span className="nav-badge">{pl.trackIds.length}</span>
                </button>
                <div className="playlist-row-actions">
                  <button
                    className="playlist-mini-btn"
                    title="Ubah nama playlist"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(pl.id);
                      setRenameText(pl.name);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    className="playlist-mini-btn danger"
                    title="Hapus playlist"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePlaylist(pl.id);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <button
        className="glass-btn"
        style={{
          width: '100%',
          fontSize: 12,
          padding: '9px 11px',
          borderColor: 'rgba(var(--accent-secondary-rgb), 0.32)',
          background: 'rgba(var(--accent-secondary-rgb), 0.1)',
          marginTop: 4,
        }}
        onClick={() => {
          onOpenInstall();
          onCloseMobile();
        }}
      >
        <Smartphone size={14} style={{ color: 'var(--accent-secondary)' }} />
        {isInstalled ? 'Mode Layar Mati HP' : 'Install ke HP & Layar Mati'}
      </button>
    </aside>
  );
};
