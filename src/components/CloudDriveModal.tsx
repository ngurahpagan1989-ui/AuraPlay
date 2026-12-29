import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  FolderSync,
  Globe,
  HelpCircle,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { DriveFolderSource } from '../types';
import { parseGoogleDriveInput } from '../utils/googleDrive';

interface CloudDriveModalProps {
  apiKey: string;
  driveFolders: DriveFolderSource[];
  syncing: boolean;
  syncStatus: string | null;
  onSaveApiKey: (key: string) => void;
  onImportDriveLink: (link: string, apiKey: string) => Promise<boolean>;
  onResyncFolder: (folder: DriveFolderSource) => Promise<void>;
  onRemoveFolder: (folder: DriveFolderSource) => Promise<void>;
  onAddDirectUrl: (
    url: string,
    title: string,
    artist: string,
    mediaType: 'auto' | 'audio' | 'video'
  ) => Promise<boolean>;
  onClose: () => void;
}

export const CloudDriveModal: React.FC<CloudDriveModalProps> = ({
  apiKey,
  driveFolders,
  syncing,
  syncStatus,
  onSaveApiKey,
  onImportDriveLink,
  onResyncFolder,
  onRemoveFolder,
  onAddDirectUrl,
  onClose,
}) => {
  const [tab, setTab] = useState<'gdrive' | 'url'>('gdrive');
  const [keyDraft, setKeyDraft] = useState(apiKey);
  const [showKey, setShowKey] = useState(false);
  const [showGuide, setShowGuide] = useState(!apiKey);
  const [driveInput, setDriveInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Direct URL state
  const [directUrl, setDirectUrl] = useState('');
  const [directTitle, setDirectTitle] = useState('');
  const [directArtist, setDirectArtist] = useState('');
  const [directType, setDirectType] = useState<'auto' | 'audio' | 'video'>('auto');

  const isDriveUrlInDirectTab = Boolean(directUrl.trim() && parseGoogleDriveInput(directUrl));

  const handleDriveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedLink = driveInput.trim();
    if (!trimmedLink) {
      setErrorMsg('Tempel link Folder atau File Google Drive terlebih dahulu.');
      return;
    }
    const cleanKey = keyDraft.trim();
    onSaveApiKey(cleanKey);
    try {
      const ok = await onImportDriveLink(trimmedLink, cleanKey);
      if (ok) {
        setDriveInput('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengambil media dari Google Drive.');
    }
  };

  const handleDirectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedUrl = directUrl.trim();
    if (!trimmedUrl) {
      setErrorMsg('Masukkan URL langsung file audio atau video.');
      return;
    }
    if (parseGoogleDriveInput(trimmedUrl)) {
      setTab('gdrive');
      setDriveInput(trimmedUrl);
      setDirectUrl('');
      setErrorMsg(
        'Link Google Drive dipindahkan ke tab Google Drive agar dapat diputar dengan stabil.'
      );
      return;
    }
    try {
      const ok = await onAddDirectUrl(trimmedUrl, directTitle, directArtist, directType);
      if (ok) {
        setDirectUrl('');
        setDirectTitle('');
        setDirectArtist('');
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'URL tidak valid.');
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !syncing && onClose()}>
      <div
        className="modal-card glass-strong"
        style={{ maxWidth: 580 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title-row">
            <Cloud size={21} style={{ color: 'var(--accent-secondary)' }} />
            <div>
              <h3>Google Drive & Streaming Online</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Putar MP3, MP4 & lirik .lrc langsung dari Google Drive atau link URL
              </div>
            </div>
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            disabled={syncing}
            aria-label="Tutup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="cloud-modal-tabs">
          <button
            type="button"
            className={`cloud-modal-tab ${tab === 'gdrive' ? 'active' : ''}`}
            onClick={() => {
              setTab('gdrive');
              setErrorMsg(null);
            }}
          >
            <Cloud size={14} /> Google Drive (Folder / File)
          </button>
          <button
            type="button"
            className={`cloud-modal-tab ${tab === 'url' ? 'active' : ''}`}
            onClick={() => {
              setTab('url');
              setErrorMsg(null);
            }}
          >
            <Globe size={14} /> Link URL Langsung
          </button>
        </div>

        {errorMsg && (
          <div className="cloud-alert-box">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {tab === 'gdrive' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Step 1: API Key */}
            <div className="pwa-section-box">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <div className="pwa-section-title">
                  <KeyRound size={15} style={{ color: 'var(--accent-primary)' }} />
                  <span>1. Google Drive API Key (Gratis)</span>
                </div>
                {keyDraft.trim() ? (
                  <span className="lrc-tag" style={{ padding: '2px 8px', fontSize: 10.5 }}>
                    <CheckCircle2
                      size={11}
                      style={{ verticalAlign: 'middle', marginRight: 4 }}
                    />
                    SIAP STREAMING + EQ
                  </span>
                ) : (
                  <span
                    className="mp4-tag"
                    style={{ padding: '2px 8px', fontSize: 10.5 }}
                  >
                    WAJIB UNTUK FOLDER
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={keyDraft}
                    onChange={(e) => {
                      setKeyDraft(e.target.value);
                      onSaveApiKey(e.target.value.trim());
                    }}
                    placeholder="Tempel Google Drive API Key (AIzaSy...)"
                    className="glass-input"
                    style={{ paddingRight: 36, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="search-clear"
                    onClick={() => setShowKey((v) => !v)}
                    title={showKey ? 'Sembunyikan API Key' : 'Lihat API Key'}
                    aria-label={showKey ? 'Sembunyikan API Key' : 'Lihat API Key'}
                  >
                    {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                API Key hanya disimpan lokal di browser perangkatmu dan langsung terhubung ke{' '}
                <code>googleapis.com</code> agar streaming MP3/MP4 mendukung <strong>Equalizer 10-Band</strong>.
              </div>

              <button
                type="button"
                className="cloud-guide-toggle"
                onClick={() => setShowGuide((v) => !v)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <HelpCircle size={13} style={{ color: 'var(--accent-secondary)' }} />
                  Cara membuat Google Drive API Key gratis (~2 menit)
                </span>
                {showGuide ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showGuide && (
                <div className="cloud-guide-box">
                  <div className="pwa-step-item">
                    <span className="pwa-step-num">1</span>
                    <span>
                      Buka{' '}
                      <a
                        href="https://console.cloud.google.com/apis/library/drive.googleapis.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cloud-ext-link"
                      >
                        Google Cloud — Drive API <ExternalLink size={11} />
                      </a>{' '}
                      lalu buat Project (jika belum ada) dan klik tombol <strong>Enable</strong>.
                    </span>
                  </div>
                  <div className="pwa-step-item">
                    <span className="pwa-step-num">2</span>
                    <span>
                      Buka menu{' '}
                      <a
                        href="https://console.cloud.google.com/apis/credentials"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cloud-ext-link"
                      >
                        Credentials <ExternalLink size={11} />
                      </a>{' '}
                      → klik <strong>+ Create Credentials</strong> → pilih <strong>API key</strong>,
                      lalu salin kodenya (<code>AIza...</code>) ke kotak di atas.
                    </span>
                  </div>
                  <div className="pwa-step-item">
                    <span className="pwa-step-num">3</span>
                    <span>
                      Di Google Drive, klik kanan <strong>Folder musik</strong> atau file MP3/MP4 →{' '}
                      <strong>Bagikan (Share)</strong> → ubah akses menjadi{' '}
                      <strong>&ldquo;Siapa saja yang memiliki link&rdquo;</strong>.
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Drive Folder or File Link */}
            <form onSubmit={(e) => void handleDriveSubmit(e)} className="pwa-section-box">
              <div className="pwa-section-title">
                <FolderSync size={15} style={{ color: 'var(--accent-secondary)' }} />
                <span>2. Link Folder atau File Google Drive</span>
              </div>

              <input
                type="text"
                value={driveInput}
                onChange={(e) => setDriveInput(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/... atau /file/d/..."
                className="glass-input"
                disabled={syncing}
              />

              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                Mendukung 1 folder penuh (otomatis membaca semua MP3, MP4, subfolder album, &
                memasangkan lirik <code>.lrc</code>) maupun link 1 file.
              </div>

              <button
                type="submit"
                className="glass-btn glass-btn-accent"
                style={{ width: '100%', padding: '10px 14px' }}
                disabled={syncing}
              >
                {syncing ? (
                  <>
                    <Loader2 size={15} className="spin-anim" />
                    <span>{syncStatus || 'Menghubungkan ke Google Drive...'}</span>
                  </>
                ) : (
                  <>
                    <Cloud size={15} /> Ambil & Sinkron dari Google Drive
                  </>
                )}
              </button>
            </form>

            {/* Connected Folders List */}
            {driveFolders.length > 0 && (
              <div className="pwa-section-box">
                <div className="pwa-section-title">
                  <RefreshCw size={14} style={{ color: 'var(--accent-primary)' }} />
                  <span>Folder Google Drive Terhubung ({driveFolders.length})</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {driveFolders.map((folder) => (
                    <div key={folder.id} className="cloud-folder-item">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {folder.name}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {folder.trackCount} media • Disinkron{' '}
                          {new Date(folder.lastSyncedAt).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="glass-btn"
                          style={{ padding: '5px 10px', fontSize: 11.5 }}
                          disabled={syncing}
                          onClick={() => {
                            setErrorMsg(null);
                            onSaveApiKey(keyDraft.trim());
                            void onResyncFolder(folder).catch((err) =>
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Gagal sinkron ulang.'
                              )
                            );
                          }}
                          title="Perbarui isi lagu dari folder Drive ini"
                        >
                          <RefreshCw size={12} className={syncing ? 'spin-anim' : ''} /> Sinkron
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30, color: '#fda4af' }}
                          disabled={syncing}
                          onClick={() => void onRemoveFolder(folder)}
                          title="Hapus folder Drive beserta lagu online-nya"
                          aria-label="Hapus folder Drive"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleDirectSubmit(e)}
            className="pwa-section-box"
            style={{ gap: 12 }}
          >
            <div className="pwa-section-title">
              <Globe size={15} style={{ color: 'var(--accent-secondary)' }} />
              <span>Streaming Link Audio / Video Langsung</span>
            </div>

            <div>
              <label className="cloud-field-label">URL Media (MP3, MP4, WAV, FLAC, Stream)</label>
              <input
                type="url"
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://example.com/musik.mp3 atau link Dropbox"
                className="glass-input"
                required
              />
            </div>

            {isDriveUrlInDirectTab && (
              <div className="eq-bg-banner">
                <span>
                  Terdeteksi link <strong>Google Drive</strong>. Gunakan tab Google Drive agar
                  streaming tidak diblokir Google.
                </span>
                <button
                  type="button"
                  className="glass-btn glass-btn-accent"
                  style={{ padding: '5px 10px', fontSize: 11.5, flexShrink: 0 }}
                  onClick={() => {
                    setDriveInput(directUrl.trim());
                    setDirectUrl('');
                    setTab('gdrive');
                  }}
                >
                  Pindah ke Tab Drive
                </button>
              </div>
            )}

            <div className="cloud-two-col">
              <div>
                <label className="cloud-field-label">Judul (Opsional)</label>
                <input
                  type="text"
                  value={directTitle}
                  onChange={(e) => setDirectTitle(e.target.value)}
                  placeholder="Otomatis dari nama file"
                  className="glass-input"
                />
              </div>
              <div>
                <label className="cloud-field-label">Artis (Opsional)</label>
                <input
                  type="text"
                  value={directArtist}
                  onChange={(e) => setDirectArtist(e.target.value)}
                  placeholder="Otomatis dari nama file"
                  className="glass-input"
                />
              </div>
            </div>

            <div>
              <label className="cloud-field-label">Jenis Media</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['auto', 'audio', 'video'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`chip-pill ${directType === t ? 'active' : ''}`}
                    onClick={() => setDirectType(t)}
                  >
                    {t === 'auto'
                      ? 'Deteksi Otomatis'
                      : t === 'audio'
                        ? 'Audio (MP3/WAV)'
                        : 'Video (MP4)'}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Mendukung direct link Archive.org, Cloudflare R2, Supabase Storage, Dropbox, GitHub
              Raw/Release, maupun URL radio internet.
            </div>

            <button
              type="submit"
              className="glass-btn glass-btn-accent"
              style={{ width: '100%', padding: '11px 14px' }}
            >
              <Play size={15} fill="currentColor" /> Tambah & Putar Online Sekarang
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
