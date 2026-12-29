import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  Info,
  Keyboard,
  ListMusic,
  Menu,
  Mic2,
  Moon,
  Music2,
  Play,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { audioEngine } from './audio/audioEngine';
import { CoverArt } from './components/CoverArt';
import { EqualizerModal } from './components/EqualizerModal';
import { FullscreenPlayer } from './components/FullscreenPlayer';
import { InstallModal, type BeforeInstallPromptEvent } from './components/InstallModal';
import { LyricsPanel } from './components/LyricsPanel';
import { MediaInfoPanel } from './components/MediaInfoPanel';
import { MiniPlayer } from './components/MiniPlayer';
import { PlayerBar } from './components/PlayerBar';
import { QueuePanel } from './components/QueuePanel';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Sidebar } from './components/Sidebar';
import { SleepTimerModal } from './components/SleepTimerModal';
import { TrackList } from './components/TrackList';
import { VideoSurface } from './components/VideoSurface';
import { Visualizer } from './components/Visualizer';
import type {
  AppSettings,
  EqState,
  MediaFilter,
  MediaViewMode,
  NavView,
  Playlist,
  RepeatMode,
  SleepTimerState,
  SortBy,
  Track,
  VisualizerMode,
} from './types';
import { DEFAULT_PALETTE } from './utils/colorExtract';
import { generateDemoTracks } from './utils/demoTracks';
import { formatTime } from './utils/lrcParser';
import { extractTrackMetadata, isLrcFile, isMediaFile, stripExtension } from './utils/metadata';
import {
  deletePlaylistFromDb,
  deleteTrackFromDb,
  getAllPlaylists,
  getAllTracks,
  getTrackBlob,
  loadSettings,
  savePlaylist,
  saveSettings,
  saveTrack,
  updateTrackMeta,
} from './utils/storage';

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

let initialSeedPromise: Promise<void> | null = null;

async function ensureInitialDemoSeed(): Promise<void> {
  if (!initialSeedPromise) {
    initialSeedPromise = (async () => {
      const demos = await generateDemoTracks();
      for (const item of demos) {
        await saveTrack(item.track, item.blob);
      }
      localStorage.setItem('auraplay_seeded_v1', '1');
    })();
  }
  await initialSeedPromise;
}

export const App: React.FC = () => {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  // Navigation & filtering
  const [activeView, setActiveView] = useState<NavView>('library');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('added');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Playback state
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [playbackOrderIds, setPlaybackOrderIds] = useState<string[]>([]);
  const [priorityQueueIds, setPriorityQueueIds] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaViewMode, setMediaViewMode] = useState<MediaViewMode>('song');

  // Panels & Modals (keep side drawer closed by default on narrow mobile screens)
  const [sidePanel, setSidePanel] = useState<'none' | 'queue' | 'lyrics' | 'info'>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 900 ? 'none' : 'lyrics'
  );
  const [showEq, setShowEq] = useState(false);
  const [showSleepTimer, setShowSleepTimer] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showInstall, setShowInstall] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [miniMode, setMiniMode] = useState(false);

  // PWA Install State
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone)
    );
  });
  const isIOS = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return (
      /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }, []);

  // Sleep Timer
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState>({
    active: false,
    mode: 'duration',
    remainingSec: 0,
    totalSec: 0,
  });

  // Drag & Drop / Loading / Toast
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  // Track map for O(1) lookup
  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const currentTrack = useMemo(
    () => (currentTrackId ? trackMap.get(currentTrackId) || null : null),
    [currentTrackId, trackMap]
  );

  const favoriteSet = useMemo(() => new Set(settings.favoriteIds), [settings.favoriteIds]);

  const hasDemoTracks = useMemo(() => tracks.some((t) => t.isDemo), [tracks]);

  // Persist settings & sync with audioEngine
  useEffect(() => {
    saveSettings(settings);
    audioEngine.setVolume(settings.volume);
    audioEngine.setMuted(settings.muted);
    audioEngine.setPlaybackRate(settings.playbackRate);
    audioEngine.applyEq(settings.eq);
  }, [settings]);

  // Sync dual-pipeline Background Safe Mode cleanly
  useEffect(() => {
    void audioEngine.setBackgroundSafeMode(settings.backgroundSafeMode);
  }, [settings.backgroundSafeMode]);

  // Capture Android/Desktop PWA install prompt & installed status
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      setShowInstall(false);
      showToast('AuraPlay berhasil diinstal di perangkatmu!');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [showToast]);

  const handleTriggerInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      setShowInstall(false);
    }
  };

  // Apply adaptive cover art palette to CSS variables
  useEffect(() => {
    const pal = currentTrack?.palette || DEFAULT_PALETTE;
    const root = document.documentElement.style;
    root.setProperty('--accent-primary', pal.primary);
    root.setProperty('--accent-secondary', pal.secondary);
    root.setProperty('--accent-tertiary', pal.tertiary);
    root.setProperty('--accent-primary-rgb', pal.primaryRgb);
    root.setProperty('--accent-secondary-rgb', pal.secondaryRgb);
    root.setProperty('--accent-tertiary-rgb', pal.tertiaryRgb);
  }, [currentTrack?.palette]);

  // Load Demo Tracks helper
  const handleLoadDemo = useCallback(
    async (silent = false) => {
      setImporting(true);
      try {
        const demos = await generateDemoTracks();
        for (const item of demos) {
          await saveTrack(item.track, item.blob);
        }
        const refreshed = await getAllTracks();
        setTracks(refreshed);
        setPlaybackOrderIds((prev) => (prev.length === 0 ? refreshed.map((t) => t.id) : prev));
        setCurrentTrackId((prev) => prev || demos[0].track.id);
        if (!silent) showToast('3 lagu demo siap diputar!');
      } catch {
        if (!silent) showToast('Gagal memuat lagu demo.');
      } finally {
        setImporting(false);
      }
    },
    [showToast]
  );

  // Initial load from IndexedDB (seed demo tracks on very first launch)
  useEffect(() => {
    let active = true;
    (async () => {
      const [storedTracks, storedPlaylists] = await Promise.all([
        getAllTracks(),
        getAllPlaylists(),
      ]);
      if (!active) return;
      setPlaylists(storedPlaylists);

      if (storedTracks.length > 0) {
        setTracks(storedTracks);
        setPlaybackOrderIds(storedTracks.map((t) => t.id));
        setCurrentTrackId(storedTracks[0].id);
      } else {
        const firstRunDone = localStorage.getItem('auraplay_seeded_v1');
        if (!firstRunDone) {
          await ensureInitialDemoSeed();
          const seeded = await getAllTracks();
          if (!active) return;
          setTracks(seeded);
          setPlaybackOrderIds(seeded.map((t) => t.id));
          if (seeded.length > 0) setCurrentTrackId(seeded[0].id);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Core Play Track Routine
  const loadAndPlayTrack = useCallback(
    async (track: Track, contextIds?: string[], autoPlay = true) => {
      const blob = await getTrackBlob(track.id);
      if (!blob) {
        showToast(`File audio untuk "${track.title}" tidak ditemukan.`);
        return;
      }

      setCurrentTrackId(track.id);
      setMediaViewMode(track.mediaType === 'video' ? 'video' : 'song');
      if (contextIds && contextIds.length > 0) {
        setPlaybackOrderIds(contextIds);
      }

      audioEngine.loadBlob(blob, track.coverArt);
      audioEngine.setPlaybackRate(settings.playbackRate);
      setCurrentTime(0);
      setDuration(track.duration || 0);

      // Update recently played
      setSettings((prev) => {
        const nextRecent = [track.id, ...prev.recentIds.filter((id) => id !== track.id)].slice(
          0,
          30
        );
        return { ...prev, recentIds: nextRecent };
      });

      if (autoPlay) {
        try {
          await audioEngine.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }
    },
    [settings.playbackRate, showToast]
  );

  // Refs for stable audio event listeners
  const latestRef = useRef({
    currentTrack,
    tracks,
    playbackOrderIds,
    priorityQueueIds,
    settings,
    sleepTimer,
  });
  latestRef.current = {
    currentTrack,
    tracks,
    playbackOrderIds,
    priorityQueueIds,
    settings,
    sleepTimer,
  };

  const playNextTrack = useCallback(
    async (fromEnded = false) => {
      const {
        currentTrack: cur,
        tracks: allTracks,
        playbackOrderIds: order,
        priorityQueueIds: pQueue,
        settings: curSettings,
        sleepTimer: timer,
      } = latestRef.current;

      if (fromEnded && timer.active && timer.mode === 'end-of-track') {
        audioEngine.pause();
        setIsPlaying(false);
        setSleepTimer({ active: false, mode: 'duration', remainingSec: 0, totalSec: 0 });
        showToast('Sleep Timer: berhenti di akhir lagu');
        return;
      }

      if (fromEnded && curSettings.repeat === 'one' && cur) {
        audioEngine.seek(0);
        await audioEngine.play().catch(() => {});
        return;
      }

      // Priority queue always takes precedence
      if (pQueue.length > 0) {
        const [nextId, ...rest] = pQueue;
        setPriorityQueueIds(rest);
        const nextTrk = allTracks.find((t) => t.id === nextId);
        if (nextTrk) {
          await loadAndPlayTrack(nextTrk);
          return;
        }
      }

      const validOrder = order.filter((id) => allTracks.some((t) => t.id === id));
      const pool = validOrder.length > 0 ? validOrder : allTracks.map((t) => t.id);
      if (pool.length === 0) return;

      let nextId: string | undefined;
      if (curSettings.shuffle && pool.length > 1) {
        const candidates = pool.filter((id) => id !== cur?.id);
        nextId = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        const curIdx = cur ? pool.indexOf(cur.id) : -1;
        if (curIdx >= 0 && curIdx < pool.length - 1) {
          nextId = pool[curIdx + 1];
        } else if (!fromEnded || curSettings.repeat === 'all') {
          nextId = pool[0];
        }
      }

      if (nextId) {
        const nextTrk = allTracks.find((t) => t.id === nextId);
        if (nextTrk) {
          await loadAndPlayTrack(nextTrk);
        }
      } else {
        setIsPlaying(false);
      }
    },
    [loadAndPlayTrack, showToast]
  );

  const playPrevTrack = useCallback(async () => {
    const { currentTrack: cur, tracks: allTracks, playbackOrderIds: order } = latestRef.current;
    // If more than 3s into current song, restart it
    if (audioEngine.audio.currentTime > 3) {
      audioEngine.seek(0);
      setCurrentTime(0);
      return;
    }

    const validOrder = order.filter((id) => allTracks.some((t) => t.id === id));
    const pool = validOrder.length > 0 ? validOrder : allTracks.map((t) => t.id);
    if (pool.length === 0) return;

    const curIdx = cur ? pool.indexOf(cur.id) : 0;
    const prevIdx = curIdx > 0 ? curIdx - 1 : pool.length - 1;
    const prevTrk = allTracks.find((t) => t.id === pool[prevIdx]);
    if (prevTrk) {
      await loadAndPlayTrack(prevTrk);
    }
  }, [loadAndPlayTrack]);

  const togglePlayPause = useCallback(async () => {
    if (!currentTrack) {
      if (tracks.length > 0) {
        await loadAndPlayTrack(tracks[0], tracks.map((t) => t.id));
      }
      return;
    }

    // If audio element has no src loaded yet (e.g. just opened app with persisted track)
    if (!audioEngine.hasLoadedSource()) {
      await loadAndPlayTrack(currentTrack);
      return;
    }

    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      try {
        audioEngine.resetFade();
        await audioEngine.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  }, [currentTrack, tracks, isPlaying, loadAndPlayTrack]);

  // Subscribe to dual-pipeline AudioEngine events
  useEffect(() => {
    return audioEngine.subscribe({
      onTimeUpdate: (time) => setCurrentTime(time),
      onLoadedMetadata: (dur) => setDuration(dur),
      onPlay: () => setIsPlaying(true),
      onPause: () => setIsPlaying(false),
      onEnded: () => {
        void playNextTrack(true);
      },
    });
  }, [playNextTrack]);

  // OS Media Session Integration (Android/iOS Lock Screen, Bluetooth & Windows flyout)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    try {
      const isRasterCover =
        currentTrack.coverArt && !currentTrack.coverArt.startsWith('data:image/svg');
      const fallbackIconUrl = new URL('./icons/icon-512.png', window.location.href).href;
      const artwork: MediaImage[] = isRasterCover
        ? [
            { src: currentTrack.coverArt!, sizes: '512x512', type: 'image/png' },
            { src: fallbackIconUrl, sizes: '512x512', type: 'image/png' },
          ]
        : [
            { src: fallbackIconUrl, sizes: '512x512', type: 'image/png' },
            { src: new URL('./icons/icon-192.png', window.location.href).href, sizes: '192x192', type: 'image/png' },
          ];

      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork,
      });
      navigator.mediaSession.setActionHandler('play', () => void togglePlayPause());
      navigator.mediaSession.setActionHandler('pause', () => void togglePlayPause());
      navigator.mediaSession.setActionHandler('previoustrack', () => void playPrevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => void playNextTrack(false));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          audioEngine.seek(details.seekTime);
          setCurrentTime(details.seekTime);
        }
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = details.seekOffset || 10;
        const next = Math.max(0, audioEngine.audio.currentTime - offset);
        audioEngine.seek(next);
        setCurrentTime(next);
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = details.seekOffset || 10;
        const next = audioEngine.audio.currentTime + offset;
        audioEngine.seek(next);
        setCurrentTime(next);
      });
      audioEngine.syncMediaPosition();
    } catch {
      // ignore unsupported mediaSession actions
    }
  }, [currentTrack, togglePlayPause, playPrevTrack, playNextTrack]);

  // Wall-clock Sleep Timer countdown (stays accurate even when phone screen is locked!)
  useEffect(() => {
    if (!sleepTimer.active || sleepTimer.mode !== 'duration') return;
    const tick = () => {
      setSleepTimer((prev) => {
        if (!prev.active || prev.mode !== 'duration') return prev;
        const remaining = prev.endTimestamp
          ? Math.max(0, Math.ceil((prev.endTimestamp - Date.now()) / 1000))
          : Math.max(0, prev.remainingSec - 1);

        if (remaining <= 5 && remaining > 0) {
          audioEngine.setFadeMultiplier(remaining / 5, 0.9);
        }
        if (remaining <= 0) {
          audioEngine.pause();
          setIsPlaying(false);
          window.setTimeout(() => audioEngine.resetFade(), 120);
          showToast('Sleep Timer selesai — musik dijeda');
          return { active: false, mode: 'duration', remainingSec: 0, totalSec: 0 };
        }
        return remaining === prev.remainingSec ? prev : { ...prev, remainingSec: remaining };
      });
    };

    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [sleepTimer.active, sleepTimer.mode, showToast]);

  // File & Folder Import Handler (supports pairing .mp3 + .lrc!)
  const handleImportFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const mediaFiles = files.filter(isMediaFile);
      const lrcFiles = files.filter(isLrcFile);

      if (mediaFiles.length === 0 && lrcFiles.length === 0) {
        showToast(
          'Format tidak didukung. Pilih file audio (.mp3, .wav, .flac, .m4a), video (.mp4, .webm, .mov), atau .lrc.'
        );
        return;
      }

      setImporting(true);
      try {
        const lrcMap = new Map<string, string>();
        for (const lf of lrcFiles) {
          const text = await lf.text();
          lrcMap.set(stripExtension(lf.name).toLowerCase(), text);
        }

        // Case 1: Only .lrc files dropped/selected -> match existing tracks or attach to active track
        if (mediaFiles.length === 0 && lrcFiles.length > 0) {
          let updatedCount = 0;
          const nextTracks = [...tracks];
          for (const [base, text] of lrcMap.entries()) {
            const matchIdx = nextTracks.findIndex(
              (t) =>
                stripExtension(t.fileName).toLowerCase() === base ||
                t.title.toLowerCase() === base
            );
            if (matchIdx >= 0) {
              const updated = { ...nextTracks[matchIdx], lyrics: text };
              nextTracks[matchIdx] = updated;
              await updateTrackMeta(updated);
              updatedCount++;
            } else if (lrcFiles.length === 1 && currentTrack) {
              const curIdx = nextTracks.findIndex((t) => t.id === currentTrack.id);
              if (curIdx >= 0) {
                const updated = { ...nextTracks[curIdx], lyrics: text };
                nextTracks[curIdx] = updated;
                await updateTrackMeta(updated);
                updatedCount++;
              }
            }
          }
          setTracks(nextTracks);
          showToast(
            updatedCount > 0
              ? `Lirik .lrc berhasil dipasangkan ke ${updatedCount} lagu!`
              : 'Tidak ada lagu yang cocok dengan nama file .lrc tersebut.'
          );
          return;
        }

        // Case 2: Audio & Video files imported (optionally paired with .lrc)
        const newlyAdded: Track[] = [];
        for (const file of mediaFiles) {
          const base = stripExtension(file.name).toLowerCase();
          const pairedLrc = lrcMap.get(base);
          const meta = await extractTrackMetadata(file, pairedLrc);
          await saveTrack(meta, file);
          newlyAdded.push(meta);
        }

        const refreshed = await getAllTracks();
        setTracks(refreshed);
        setPlaybackOrderIds(refreshed.map((t) => t.id));
        if (!currentTrackId && newlyAdded.length > 0) {
          await loadAndPlayTrack(newlyAdded[0], refreshed.map((t) => t.id), false);
        }
        const vidCount = newlyAdded.filter((t) => t.mediaType === 'video').length;
        const audCount = newlyAdded.length - vidCount;
        const summary =
          vidCount > 0 && audCount > 0
            ? `${audCount} audio & ${vidCount} video MP4 ditambahkan!`
            : vidCount > 0
              ? `${vidCount} video MP4 berhasil ditambahkan!`
              : `${audCount} lagu berhasil ditambahkan ke pustaka!`;
        showToast(summary);
      } catch {
        showToast('Sebagian file gagal diimpor.');
      } finally {
        setImporting(false);
      }
    },
    [tracks, currentTrack, currentTrackId, loadAndPlayTrack, showToast]
  );

  // Window Drag & Drop Events
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types || []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFiles(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDraggingFiles(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        void handleImportFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleImportFiles]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (showEq) setShowEq(false);
        else if (showSleepTimer) setShowSleepTimer(false);
        else if (showShortcuts) setShowShortcuts(false);
        else if (showInstall) setShowInstall(false);
        else if (fullscreen) setFullscreen(false);
        else if (miniMode) setMiniMode(false);
        return;
      }

      if (typing) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void togglePlayPause();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        void playNextTrack(false);
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        void playPrevTrack();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = audioEngine.audio.currentTime + 5;
        audioEngine.seek(next);
        setCurrentTime(next);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = Math.max(0, audioEngine.audio.currentTime - 5);
        audioEngine.seek(next);
        setCurrentTime(next);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSettings((p) => ({ ...p, muted: false, volume: Math.min(1, +(p.volume + 0.05).toFixed(2)) }));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSettings((p) => ({ ...p, volume: Math.max(0, +(p.volume - 0.05).toFixed(2)) }));
      } else if (e.key.toLowerCase() === 'm') {
        setSettings((p) => ({ ...p, muted: !p.muted }));
      } else if (e.key.toLowerCase() === 's') {
        setSettings((p) => ({ ...p, shuffle: !p.shuffle }));
      } else if (e.key.toLowerCase() === 'r') {
        setSettings((p) => {
          const next: RepeatMode = p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off';
          return { ...p, repeat: next };
        });
      } else if (e.key.toLowerCase() === 'l') {
        setSidePanel((p) => (p === 'lyrics' ? 'none' : 'lyrics'));
      } else if (e.key.toLowerCase() === 'q') {
        setSidePanel((p) => (p === 'queue' ? 'none' : 'queue'));
      } else if (e.key.toLowerCase() === 'e') {
        setShowEq((v) => !v);
      } else if (e.key.toLowerCase() === 't') {
        setShowSleepTimer((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        setFullscreen((v) => !v);
      } else if (e.key.toLowerCase() === 'v') {
        setMediaViewMode((m) => (m === 'song' ? 'video' : 'song'));
      } else if (e.key.toLowerCase() === 'p') {
        setMiniMode((v) => !v);
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '?') {
        setShowShortcuts((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showEq,
    showSleepTimer,
    showShortcuts,
    showInstall,
    fullscreen,
    miniMode,
    togglePlayPause,
    playNextTrack,
    playPrevTrack,
  ]);

  // Playlist CRUD
  const handleCreatePlaylist = async (name: string) => {
    const pl: Playlist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      trackIds: [],
      createdAt: Date.now(),
    };
    await savePlaylist(pl);
    setPlaylists((prev) => [...prev, pl]);
    setActiveView(`playlist:${pl.id}`);
    showToast(`Playlist "${name}" dibuat`);
  };

  const handleRenamePlaylist = async (id: string, name: string) => {
    const target = playlists.find((p) => p.id === id);
    if (!target) return;
    const updated = { ...target, name };
    await savePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === id ? updated : p)));
    showToast(`Nama playlist diubah menjadi "${name}"`);
  };

  const handleDeletePlaylist = async (id: string) => {
    await deletePlaylistFromDb(id);
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    if (activeView === `playlist:${id}`) setActiveView('library');
    showToast('Playlist dihapus');
  };

  const handleAddToPlaylist = async (playlistId: string, trackId: string) => {
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    if (pl.trackIds.includes(trackId)) {
      showToast(`Lagu sudah ada di playlist "${pl.name}"`);
      return;
    }
    const updated: Playlist = { ...pl, trackIds: [...pl.trackIds, trackId] };
    await savePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    showToast(`Ditambahkan ke "${pl.name}"`);
  };

  const handleRemoveFromPlaylist = async (playlistId: string, trackId: string) => {
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const updated: Playlist = {
      ...pl,
      trackIds: pl.trackIds.filter((id) => id !== trackId),
    };
    await savePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    showToast(`Dihapus dari "${pl.name}"`);
  };

  const handleReorderPlaylist = async (playlistId: string, fromIdx: number, toIdx: number) => {
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const nextIds = [...pl.trackIds];
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    const updated = { ...pl, trackIds: nextIds };
    await savePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
  };

  // Track Actions
  const handleToggleFavorite = (trackId: string) => {
    setSettings((prev) => {
      const exists = prev.favoriteIds.includes(trackId);
      const nextFavs = exists
        ? prev.favoriteIds.filter((id) => id !== trackId)
        : [trackId, ...prev.favoriteIds];
      return { ...prev, favoriteIds: nextFavs };
    });
  };

  const handleSaveLyrics = async (trackId: string, lyrics: string) => {
    const target = trackMap.get(trackId);
    if (!target) return;
    const updated: Track = { ...target, lyrics };
    await updateTrackMeta(updated);
    setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
    showToast('Lirik berhasil disimpan!');
  };

  const handleDeleteTrack = async (trackId: string) => {
    await deleteTrackFromDb(trackId);
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    setPriorityQueueIds((prev) => prev.filter((id) => id !== trackId));
    setSettings((prev) => ({
      ...prev,
      favoriteIds: prev.favoriteIds.filter((id) => id !== trackId),
      recentIds: prev.recentIds.filter((id) => id !== trackId),
    }));
    // Clean from playlists
    const updatedPlaylists = await Promise.all(
      playlists.map(async (pl) => {
        if (!pl.trackIds.includes(trackId)) return pl;
        const nextPl = { ...pl, trackIds: pl.trackIds.filter((id) => id !== trackId) };
        await savePlaylist(nextPl);
        return nextPl;
      })
    );
    setPlaylists(updatedPlaylists);

    if (currentTrackId === trackId) {
      audioEngine.pause();
      setIsPlaying(false);
      setCurrentTrackId(null);
      setCurrentTime(0);
      setDuration(0);
    }
    showToast('Lagu dihapus dari pustaka');
  };

  // Queue helpers
  const priorityQueueTracks = useMemo(
    () => priorityQueueIds.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t)),
    [priorityQueueIds, trackMap]
  );

  const upNextTracks = useMemo(() => {
    const valid = playbackOrderIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    if (!currentTrackId) return valid;
    const idx = valid.findIndex((t) => t.id === currentTrackId);
    if (idx < 0) return valid;
    return [...valid.slice(idx + 1), ...(settings.repeat === 'all' ? valid.slice(0, idx) : [])];
  }, [playbackOrderIds, trackMap, currentTrackId, settings.repeat]);

  const handlePlayNext = (track: Track) => {
    setPriorityQueueIds((prev) => [track.id, ...prev]);
    showToast(`"${track.title}" akan diputar berikutnya`);
  };

  const handleAddToQueue = (track: Track) => {
    setPriorityQueueIds((prev) => [...prev, track.id]);
    showToast(`"${track.title}" ditambahkan ke antrean`);
  };

  const handleReorderPriority = (fromIdx: number, toIdx: number) => {
    setPriorityQueueIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  // Compute displayed tracks based on activeView + search + sort
  const activePlaylist = useMemo(() => {
    if (!activeView.startsWith('playlist:')) return null;
    const id = activeView.slice('playlist:'.length);
    return playlists.find((p) => p.id === id) || null;
  }, [activeView, playlists]);

  const videoTracksCount = useMemo(
    () => tracks.filter((t) => t.mediaType === 'video').length,
    [tracks]
  );

  const displayedTracks = useMemo(() => {
    let base: Track[] = [];
    if (activeView === 'library') {
      base = [...tracks];
      if (mediaFilter === 'audio') base = base.filter((t) => t.mediaType !== 'video');
      else if (mediaFilter === 'video') base = base.filter((t) => t.mediaType === 'video');
    } else if (activeView === 'videos') {
      base = tracks.filter((t) => t.mediaType === 'video');
    } else if (activeView === 'favorites') {
      base = settings.favoriteIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
    } else if (activeView === 'recent') {
      base = settings.recentIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
    } else if (activeView === 'queue') {
      base = [...priorityQueueTracks, ...upNextTracks];
    } else if (activePlaylist) {
      base = activePlaylist.trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      );
    }

    // Preserve manual order for playlists, queue, and recent
    if (activeView === 'library' || activeView === 'videos' || activeView === 'favorites') {
      base.sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'artist') return a.artist.localeCompare(b.artist);
        if (sortBy === 'duration') return b.duration - a.duration;
        return b.addedAt - a.addedAt;
      });
    }

    return base;
  }, [
    activeView,
    mediaFilter,
    tracks,
    settings.favoriteIds,
    settings.recentIds,
    trackMap,
    priorityQueueTracks,
    upNextTracks,
    activePlaylist,
    searchQuery,
    sortBy,
  ]);

  const viewMeta = useMemo(() => {
    if (activeView === 'library')
      return {
        title: 'Semua Media (MP3 & MP4)',
        sub: `${displayedTracks.length} item di pustaka lokal (tersimpan otomatis di perangkat)`,
        emptyTitle: 'Pustaka Musik & Video Kosong',
        emptySub:
          'Seret & lepas file MP3, MP4 (video musik), WAV, FLAC, atau lirik .lrc ke jendela ini, atau coba 3 lagu demo bawaan.',
      };
    if (activeView === 'videos')
      return {
        title: 'Video Musik (MP4)',
        sub: `${displayedTracks.length} video musik • Bisa ditonton langsung atau didengar seperti YouTube Music`,
        emptyTitle: 'Belum Ada Video Musik MP4',
        emptySub:
          'Klik tombol "MP3 / MP4" atau seret file .mp4 / .webm / .mov ke sini untuk menonton & memutarnya ala YouTube Music.',
      };
    if (activeView === 'favorites')
      return {
        title: 'Lagu Favorit',
        sub: `${displayedTracks.length} lagu yang kamu sukai`,
        emptyTitle: 'Belum Ada Lagu Favorit',
        emptySub: 'Klik ikon hati pada lagu mana saja untuk menyimpannya di sini.',
      };
    if (activeView === 'recent')
      return {
        title: 'Baru Diputar',
        sub: 'Riwayat lagu yang baru saja kamu dengarkan',
        emptyTitle: 'Riwayat Putar Kosong',
        emptySub: 'Mulai putar lagu untuk melihat riwayat dengarmu di sini.',
      };
    if (activeView === 'queue')
      return {
        title: 'Antrean Putar',
        sub: `${priorityQueueTracks.length} antrean prioritas • ${upNextTracks.length} berikutnya`,
        emptyTitle: 'Antrean Putar Kosong',
        emptySub: 'Tambahkan lagu ke antrean atau putar lagu dari pustaka.',
      };
    return {
      title: activePlaylist?.name || 'Playlist',
      sub: `${displayedTracks.length} lagu • Seret ikon garis di kiri lagu untuk mengubah urutan`,
      emptyTitle: 'Playlist Masih Kosong',
      emptySub:
        'Buka "Semua Lagu", klik ikon titik tiga (⋯) pada lagu pilihanmu, lalu pilih "Tambah ke Playlist".',
    };
  }, [activeView, displayedTracks.length, priorityQueueTracks.length, upNextTracks.length, activePlaylist]);

  const eqActive =
    settings.eq.enabled &&
    (settings.eq.preamp !== 0 || settings.eq.gains.some((g) => Math.abs(g) > 0.01));

  const cyclePlaybackRate = () => {
    setSettings((prev) => {
      const idx = PLAYBACK_RATES.indexOf(prev.playbackRate);
      const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
      showToast(`Kecepatan putar: ${nextRate}x`);
      return { ...prev, playbackRate: nextRate };
    });
  };

  const handleSeek = (time: number) => {
    audioEngine.seek(time);
    setCurrentTime(time);
  };

  const handleEqChange = (nextEq: EqState) => {
    setSettings((prev) => ({ ...prev, eq: nextEq }));
  };

  const handleVisualizerMode = (mode: VisualizerMode) => {
    setSettings((prev) => ({ ...prev, visualizerMode: mode }));
  };

  const sharedInputs = (
    <>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,video/*,.mp3,.mp4,.m4v,.webm,.mov,.mkv,.wav,.ogg,.flac,.m4a,.aac,.lrc"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );

  return (
    <>
      {sharedInputs}

      {/* Adaptive Dark Glassmorphism Ambient Backdrop */}
      <div className="ambient-backdrop">
        <div className="ambient-orb ambient-orb-1" />
        <div className="ambient-orb ambient-orb-2" />
        <div className="ambient-orb ambient-orb-3" />
        <div className="ambient-noise" />
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div className="toast-pill glass-strong">
          <Sparkles size={14} style={{ color: 'var(--accent-secondary)' }} />
          <span>{toast}</span>
        </div>
      )}

      {/* Drag & Drop Window Overlay */}
      {isDraggingFiles && (
        <div className="dropzone-overlay">
          <div className="dropzone-inner">
            <div className="empty-icon-wrap" style={{ width: 80, height: 80 }}>
              <Upload size={34} />
            </div>
            <h2 style={{ margin: 0, fontSize: 24 }}>Lepaskan File MP3, Video MP4, atau Lirik (.lrc)</h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>
              Mendukung MP3, MP4, WebM, MOV, WAV, FLAC, M4A, dan file lirik sinkron .lrc otomatis
            </p>
          </div>
        </div>
      )}

      {miniMode ? (
        <MiniPlayer
          track={currentTrack}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          volume={settings.volume}
          muted={settings.muted}
          shuffle={settings.shuffle}
          repeat={settings.repeat}
          visualizerMode={settings.visualizerMode}
          mediaViewMode={mediaViewMode}
          isFavorite={Boolean(currentTrack && favoriteSet.has(currentTrack.id))}
          sleepTimer={sleepTimer}
          onTogglePlay={() => void togglePlayPause()}
          onPrev={() => void playPrevTrack()}
          onNext={() => void playNextTrack(false)}
          onSeek={handleSeek}
          onVolumeChange={(v) => setSettings((p) => ({ ...p, volume: v, muted: v === 0 }))}
          onToggleMute={() => setSettings((p) => ({ ...p, muted: !p.muted }))}
          onToggleShuffle={() => setSettings((p) => ({ ...p, shuffle: !p.shuffle }))}
          onCycleRepeat={() =>
            setSettings((p) => ({
              ...p,
              repeat: p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off',
            }))
          }
          onChangeMediaViewMode={setMediaViewMode}
          onToggleFavorite={() => currentTrack && handleToggleFavorite(currentTrack.id)}
          onOpenEq={() => setShowEq(true)}
          onOpenSleepTimer={() => setShowSleepTimer(true)}
          onPickFiles={() => fileInputRef.current?.click()}
          onExitMiniPlayer={() => setMiniMode(false)}
        />
      ) : (
        <div className="app-shell">
          {mobileMenuOpen && (
            <div className="mobile-drawer-scrim" onClick={() => setMobileMenuOpen(false)} />
          )}
          <div className={`app-body ${sidePanel !== 'none' ? 'has-side-panel' : ''}`}>
            <Sidebar
              activeView={activeView}
              onSelectView={setActiveView}
              totalTracks={tracks.length}
              videoCount={videoTracksCount}
              favoriteCount={settings.favoriteIds.filter((id) => trackMap.has(id)).length}
              recentCount={settings.recentIds.filter((id) => trackMap.has(id)).length}
              queueCount={priorityQueueTracks.length}
              playlists={playlists}
              onCreatePlaylist={(name) => void handleCreatePlaylist(name)}
              onRenamePlaylist={(id, name) => void handleRenamePlaylist(id, name)}
              onDeletePlaylist={(id) => void handleDeletePlaylist(id)}
              onPickFiles={() => fileInputRef.current?.click()}
              onPickFolder={() => folderInputRef.current?.click()}
              onLoadDemo={() => void handleLoadDemo(false)}
              onOpenInstall={() => setShowInstall(true)}
              isInstalled={isInstalled}
              hasDemoTracks={hasDemoTracks}
              mobileOpen={mobileMenuOpen}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />

            {/* Main Content Stage */}
            <main className="main-stage glass-panel">
              <header className="top-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                  <button
                    className="icon-btn mobile-menu-btn"
                    onClick={() => setMobileMenuOpen(true)}
                    aria-label="Buka menu"
                  >
                    <Menu size={19} />
                  </button>

                  <div className="search-wrap">
                    <Search size={15} className="search-icon" />
                    <input
                      ref={searchInputRef}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari judul, artis, atau album... (tekan /)"
                      className="glass-input search-input"
                    />
                    {searchQuery && (
                      <button
                        className="search-clear"
                        onClick={() => setSearchQuery('')}
                        aria-label="Hapus pencarian"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="toolbar-right">
                  {(activeView === 'library' || activeView === 'favorites') && (
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortBy)}
                      className="glass-select"
                      aria-label="Urutkan lagu"
                    >
                      <option value="added">Terbaru</option>
                      <option value="title">Judul (A–Z)</option>
                      <option value="artist">Artis (A–Z)</option>
                      <option value="duration">Durasi Terpanjang</option>
                    </select>
                  )}

                  {sleepTimer.active && (
                    <button
                      className="chip-pill active"
                      onClick={() => setShowSleepTimer(true)}
                      title="Sleep Timer Aktif"
                    >
                      <Moon size={12} />
                      {sleepTimer.mode === 'end-of-track'
                        ? 'Akhir Lagu'
                        : formatTime(sleepTimer.remainingSec)}
                    </button>
                  )}

                  <button
                    className={`chip-pill ${settings.backgroundSafeMode || installPrompt ? 'active' : ''}`}
                    onClick={() => setShowInstall(true)}
                    title="Install ke HP & Mode Layar Mati"
                    style={{ padding: '6px 10px' }}
                  >
                    <Smartphone size={13} />
                    <span className="hide-xs">{isInstalled ? 'Layar Mati' : 'Install HP'}</span>
                  </button>

                  <button
                    className="icon-btn"
                    onClick={() => setShowEq(true)}
                    title="Equalizer (E)"
                    aria-label="Equalizer"
                  >
                    <SlidersHorizontal size={16} />
                  </button>

                  <button
                    className="icon-btn hide-xs"
                    onClick={() => setShowShortcuts(true)}
                    title="Keyboard Shortcuts (?)"
                    aria-label="Keyboard Shortcuts"
                  >
                    <Keyboard size={16} />
                  </button>
                </div>
              </header>

              {/* YouTube Music Style Hero Stage (Lagu Visualizer / Live Video MP4) */}
              {currentTrack && (
                <section className={`hero-stage ${mediaViewMode === 'video' ? 'video-active' : ''}`}>
                  <CoverArt
                    src={currentTrack.coverArt}
                    alt={currentTrack.title}
                    size={84}
                    radius={16}
                    palette={currentTrack.palette}
                    spin={currentTrack.mediaType !== 'video' && isPlaying}
                  />

                  <div className="hero-meta">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div className="hero-kicker">
                        <span className={`live-dot ${isPlaying ? 'pulsing' : ''}`} />
                        {isPlaying ? 'Sedang Diputar' : 'Siap Diputar'}
                        {currentTrack.mediaType === 'video' ? ' • Video MP4' : ' • Audio'}
                      </div>

                      {/* YouTube Music Compact Lagu | Video Switcher */}
                      <div className="ytm-mode-switch compact">
                        <button
                          className={`ytm-mode-pill ${mediaViewMode === 'song' ? 'active' : ''}`}
                          onClick={() => setMediaViewMode('song')}
                        >
                          <Music2 size={11} /> Lagu
                        </button>
                        <button
                          className={`ytm-mode-pill ${mediaViewMode === 'video' ? 'active' : ''}`}
                          onClick={() => setMediaViewMode('video')}
                        >
                          <Film size={11} /> Video
                          {currentTrack.mediaType === 'video' && (
                            <span className="ytm-dot-indicator" />
                          )}
                        </button>
                      </div>
                    </div>

                    <h2 className="hero-title">{currentTrack.title}</h2>
                    <div className="hero-artist">
                      {currentTrack.artist} — {currentTrack.album}
                    </div>
                    <div className="hero-pills">
                      <button
                        className={`chip-pill ${eqActive && !settings.backgroundSafeMode ? 'active' : ''}`}
                        onClick={() => setShowEq(true)}
                      >
                        <SlidersHorizontal size={11} /> EQ:{' '}
                        {settings.backgroundSafeMode
                          ? 'Bypass'
                          : settings.eq.enabled
                            ? settings.eq.preset
                            : 'Mati'}
                      </button>
                      <button
                        className={`chip-pill ${settings.backgroundSafeMode ? 'active' : ''}`}
                        onClick={() => setShowInstall(true)}
                        title="Pengaturan pemutaran saat layar mati"
                      >
                        <ShieldCheck size={11} />{' '}
                        {settings.backgroundSafeMode ? 'Layar Mati Stabil' : 'Studio EQ'}
                      </button>
                      <button
                        className={`chip-pill ${sidePanel === 'lyrics' ? 'active' : ''}`}
                        onClick={() => setSidePanel((p) => (p === 'lyrics' ? 'none' : 'lyrics'))}
                      >
                        <Mic2 size={11} /> Lirik
                      </button>
                      <button className="chip-pill active" onClick={() => setFullscreen(true)}>
                        Tampilan YouTube Music
                      </button>
                    </div>
                  </div>

                  {mediaViewMode === 'video' && !fullscreen ? (
                    <div className="hero-video-box">
                      <VideoSurface
                        track={currentTrack}
                        isPlaying={isPlaying}
                        visualizerMode={settings.visualizerMode}
                        compact
                        onTogglePlay={() => void togglePlayPause()}
                        onPickFiles={() => fileInputRef.current?.click()}
                      />
                    </div>
                  ) : (
                    <div className="hero-visualizer-box">
                      <div className="viz-mode-switcher">
                        {(['bars', 'radial', 'wave'] as VisualizerMode[]).map((m) => (
                          <button
                            key={m}
                            className={`viz-mode-btn ${settings.visualizerMode === m ? 'active' : ''}`}
                            onClick={() => handleVisualizerMode(m)}
                          >
                            {m === 'bars' ? 'Bars' : m === 'radial' ? 'Orb' : 'Wave'}
                          </button>
                        ))}
                      </div>
                      <Visualizer
                        mode={settings.visualizerMode}
                        isPlaying={isPlaying}
                        palette={currentTrack.palette}
                      />
                    </div>
                  )}
                </section>
              )}

              {/* Active View Track List */}
              <div className="stage-content">
                <div className="view-header">
                  <div className="view-title-group">
                    <h2>{viewMeta.title}</h2>
                    <p>{importing ? 'Memproses metadata & thumbnail media...' : viewMeta.sub}</p>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {activeView === 'library' && (
                      <div className="filter-chip-row">
                        <button
                          className={`chip-pill ${mediaFilter === 'all' ? 'active' : ''}`}
                          onClick={() => setMediaFilter('all')}
                        >
                          Semua
                        </button>
                        <button
                          className={`chip-pill ${mediaFilter === 'audio' ? 'active' : ''}`}
                          onClick={() => setMediaFilter('audio')}
                        >
                          <Music2 size={11} /> Audio
                        </button>
                        <button
                          className={`chip-pill ${mediaFilter === 'video' ? 'active' : ''}`}
                          onClick={() => setMediaFilter('video')}
                        >
                          <Film size={11} /> Video MP4 ({videoTracksCount})
                        </button>
                      </div>
                    )}

                    {displayedTracks.length > 0 && (
                      <button
                        className="glass-btn glass-btn-accent"
                        onClick={() =>
                          void loadAndPlayTrack(
                            displayedTracks[0],
                            displayedTracks.map((t) => t.id)
                          )
                        }
                      >
                        <Play size={14} fill="currentColor" /> Putar Semua
                      </button>
                    )}
                  </div>
                </div>

                <TrackList
                  tracks={displayedTracks}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  favoriteIds={favoriteSet}
                  playlists={playlists}
                  activePlaylistId={activePlaylist?.id || null}
                  canReorder={Boolean(activePlaylist && !searchQuery)}
                  emptyTitle={viewMeta.emptyTitle}
                  emptySubtitle={viewMeta.emptySub}
                  showImportCtas={activeView === 'library' || activeView === 'videos'}
                  onPlayTrack={(track) =>
                    void loadAndPlayTrack(
                      track,
                      displayedTracks.map((t) => t.id)
                    )
                  }
                  onTogglePlayPause={() => void togglePlayPause()}
                  onToggleFavorite={handleToggleFavorite}
                  onPlayNext={handlePlayNext}
                  onAddToQueue={handleAddToQueue}
                  onAddToPlaylist={(plId, trkId) => void handleAddToPlaylist(plId, trkId)}
                  onRemoveFromPlaylist={(plId, trkId) => void handleRemoveFromPlaylist(plId, trkId)}
                  onReorderTracks={
                    activePlaylist
                      ? (from, to) => void handleReorderPlaylist(activePlaylist.id, from, to)
                      : undefined
                  }
                  onOpenLyricsForTrack={(track) => {
                    if (track.id !== currentTrackId) {
                      void loadAndPlayTrack(
                        track,
                        displayedTracks.map((t) => t.id),
                        false
                      );
                    }
                    setSidePanel('lyrics');
                  }}
                  onDeleteTrack={(id) => void handleDeleteTrack(id)}
                  onPickFiles={() => fileInputRef.current?.click()}
                  onPickFolder={() => folderInputRef.current?.click()}
                  onLoadDemo={() => void handleLoadDemo(false)}
                />
              </div>
            </main>

            {/* Right Contextual Side Drawer (YouTube Music 3 Tabs: Berikutnya | Lirik | Info) */}
            {sidePanel !== 'none' && (
              <aside className="side-panel glass-panel">
                <div className="side-panel-header">
                  <div className="side-tabs">
                    <button
                      className={`side-tab ${sidePanel === 'queue' ? 'active' : ''}`}
                      onClick={() => setSidePanel('queue')}
                    >
                      <ListMusic size={12} /> Berikutnya
                    </button>
                    <button
                      className={`side-tab ${sidePanel === 'lyrics' ? 'active' : ''}`}
                      onClick={() => setSidePanel('lyrics')}
                    >
                      <Mic2 size={12} /> Lirik
                    </button>
                    <button
                      className={`side-tab ${sidePanel === 'info' ? 'active' : ''}`}
                      onClick={() => setSidePanel('info')}
                    >
                      <Info size={12} /> Info
                    </button>
                  </div>

                  <button
                    className="icon-btn"
                    style={{ width: 28, height: 28 }}
                    onClick={() => setSidePanel('none')}
                    aria-label="Tutup panel samping"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="side-panel-body">
                  {sidePanel === 'lyrics' ? (
                    <LyricsPanel
                      track={currentTrack}
                      currentTime={currentTime}
                      onSeek={handleSeek}
                      onSaveLyrics={(id, text) => void handleSaveLyrics(id, text)}
                    />
                  ) : sidePanel === 'queue' ? (
                    <QueuePanel
                      currentTrack={currentTrack}
                      isPlaying={isPlaying}
                      priorityQueue={priorityQueueTracks}
                      upNextTracks={upNextTracks}
                      onPlayTrack={(t) => void loadAndPlayTrack(t)}
                      onRemovePriorityAt={(idx) =>
                        setPriorityQueueIds((prev) => prev.filter((_, i) => i !== idx))
                      }
                      onReorderPriority={handleReorderPriority}
                      onClearPriority={() => {
                        setPriorityQueueIds([]);
                        showToast('Antrean prioritas dikosongkan');
                      }}
                    />
                  ) : (
                    <MediaInfoPanel
                      currentTrack={currentTrack}
                      allTracks={tracks}
                      onPlayTrack={(t) => void loadAndPlayTrack(t)}
                    />
                  )}
                </div>
              </aside>
            )}
          </div>

          {/* YouTube Music Style Bottom Floating Glass Player Bar */}
          <PlayerBar
            track={currentTrack}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            volume={settings.volume}
            muted={settings.muted}
            shuffle={settings.shuffle}
            repeat={settings.repeat}
            playbackRate={settings.playbackRate}
            mediaViewMode={mediaViewMode}
            isFavorite={Boolean(currentTrack && favoriteSet.has(currentTrack.id))}
            eqActive={eqActive && !settings.backgroundSafeMode}
            sidePanel={sidePanel}
            sleepTimer={sleepTimer}
            onTogglePlay={() => void togglePlayPause()}
            onPrev={() => void playPrevTrack()}
            onNext={() => void playNextTrack(false)}
            onSeek={handleSeek}
            onVolumeChange={(v) => setSettings((p) => ({ ...p, volume: v, muted: v === 0 }))}
            onToggleMute={() => setSettings((p) => ({ ...p, muted: !p.muted }))}
            onToggleShuffle={() => setSettings((p) => ({ ...p, shuffle: !p.shuffle }))}
            onCycleRepeat={() =>
              setSettings((p) => ({
                ...p,
                repeat: p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off',
              }))
            }
            onCyclePlaybackRate={cyclePlaybackRate}
            onToggleMediaViewMode={() =>
              setMediaViewMode((m) => (m === 'song' ? 'video' : 'song'))
            }
            onToggleFavorite={() => currentTrack && handleToggleFavorite(currentTrack.id)}
            onToggleSidePanel={(panel) => setSidePanel((p) => (p === panel ? 'none' : panel))}
            onOpenEq={() => setShowEq(true)}
            onOpenSleepTimer={() => setShowSleepTimer(true)}
            onEnterMiniPlayer={() => setMiniMode(true)}
            onOpenFullscreen={() => setFullscreen(true)}
          />
        </div>
      )}

      {/* Fullscreen YouTube Music Now Playing Stage */}
      {fullscreen && !miniMode && (
        <FullscreenPlayer
          track={currentTrack}
          allTracks={tracks}
          priorityQueue={priorityQueueTracks}
          upNextTracks={upNextTracks}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          shuffle={settings.shuffle}
          repeat={settings.repeat}
          playbackRate={settings.playbackRate}
          visualizerMode={settings.visualizerMode}
          mediaViewMode={mediaViewMode}
          backgroundSafeMode={settings.backgroundSafeMode}
          isFavorite={Boolean(currentTrack && favoriteSet.has(currentTrack.id))}
          sleepTimer={sleepTimer}
          onClose={() => setFullscreen(false)}
          onTogglePlay={() => void togglePlayPause()}
          onPrev={() => void playPrevTrack()}
          onNext={() => void playNextTrack(false)}
          onSeek={handleSeek}
          onToggleShuffle={() => setSettings((p) => ({ ...p, shuffle: !p.shuffle }))}
          onCycleRepeat={() =>
            setSettings((p) => ({
              ...p,
              repeat: p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off',
            }))
          }
          onCyclePlaybackRate={cyclePlaybackRate}
          onChangeVisualizerMode={handleVisualizerMode}
          onChangeMediaViewMode={setMediaViewMode}
          onToggleFavorite={() => currentTrack && handleToggleFavorite(currentTrack.id)}
          onOpenEq={() => setShowEq(true)}
          onOpenSleepTimer={() => setShowSleepTimer(true)}
          onOpenInstall={() => setShowInstall(true)}
          onSaveLyrics={(id, text) => void handleSaveLyrics(id, text)}
          onPlayTrack={(t) => void loadAndPlayTrack(t)}
          onRemovePriorityAt={(idx) =>
            setPriorityQueueIds((prev) => prev.filter((_, i) => i !== idx))
          }
          onReorderPriority={handleReorderPriority}
          onClearPriority={() => {
            setPriorityQueueIds([]);
            showToast('Antrean prioritas dikosongkan');
          }}
          onPickFiles={() => fileInputRef.current?.click()}
        />
      )}

      {/* Equalizer 10-Band Modal */}
      {showEq && (
        <EqualizerModal
          eq={settings.eq}
          backgroundSafeMode={settings.backgroundSafeMode}
          onDisableBackgroundSafeMode={() => {
            setSettings((p) => ({ ...p, backgroundSafeMode: false }));
            showToast('Beralih ke Mode Studio EQ 10-Band');
          }}
          onChange={handleEqChange}
          onClose={() => setShowEq(false)}
        />
      )}

      {/* Sleep Timer Modal */}
      {showSleepTimer && (
        <SleepTimerModal
          timer={sleepTimer}
          onStartDuration={(min) => {
            audioEngine.resetFade();
            const totalSec = min * 60;
            setSleepTimer({
              active: true,
              mode: 'duration',
              remainingSec: totalSec,
              totalSec,
              endTimestamp: Date.now() + totalSec * 1000,
            });
            showToast(`Sleep Timer diatur untuk ${min} menit`);
            setShowSleepTimer(false);
          }}
          onStartEndOfTrack={() => {
            audioEngine.resetFade();
            setSleepTimer({
              active: true,
              mode: 'end-of-track',
              remainingSec: 0,
              totalSec: 0,
            });
            showToast('Musik akan berhenti setelah lagu ini selesai');
            setShowSleepTimer(false);
          }}
          onAddMinutes={(min) =>
            setSleepTimer((prev) => {
              const extra = min * 60;
              const baseEnd = prev.endTimestamp || Date.now() + prev.remainingSec * 1000;
              return {
                ...prev,
                remainingSec: prev.remainingSec + extra,
                totalSec: prev.totalSec + extra,
                endTimestamp: baseEnd + extra * 1000,
              };
            })
          }
          onCancel={() => {
            audioEngine.resetFade();
            setSleepTimer({ active: false, mode: 'duration', remainingSec: 0, totalSec: 0 });
            showToast('Sleep Timer dimatikan');
          }}
          onClose={() => setShowSleepTimer(false)}
        />
      )}

      {/* Install PWA & Screen-Off Background Playback Modal */}
      {showInstall && (
        <InstallModal
          isInstalled={isInstalled}
          isIOS={isIOS}
          canPromptInstall={Boolean(installPrompt)}
          backgroundSafeMode={settings.backgroundSafeMode}
          onTriggerInstall={() => void handleTriggerInstall()}
          onToggleBackgroundSafeMode={(enabled) => {
            setSettings((p) => ({ ...p, backgroundSafeMode: enabled }));
            showToast(
              enabled
                ? 'Mode Layar Mati Stabil diaktifkan (Audio Native)'
                : 'Mode Studio EQ 10-Band diaktifkan'
            );
          }}
          onClose={() => setShowInstall(false)}
        />
      )}

      {/* Keyboard Shortcuts Guide Modal */}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
    </>
  );
};

export default App;
