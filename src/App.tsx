import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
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
import { CloudDriveModal } from './components/CloudDriveModal';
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
  DriveFolderSource,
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
import {
  buildGoogleDriveApiStreamUrl,
  buildGoogleDriveFallbackUrl,
  createDirectUrlTrack,
  downloadRemoteTrackBlob,
  fetchGoogleDriveItems,
} from './utils/googleDrive';
import { formatTime } from './utils/lrcParser';
import { extractTrackMetadata, isLrcFile, isMediaFile, stripExtension } from './utils/metadata';
import {
  deletePlaylistFromDb,
  deleteTrackBlobOnly,
  deleteTrackFromDb,
  getAllPlaylists,
  getAllTracks,
  getTrackBlob,
  loadSettings,
  savePlaylist,
  saveSettings,
  saveTrack,
  saveTrackOfflineBlob,
  saveTracksMetaBatch,
  updateTrackMeta,
} from './utils/storage';

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  file?: (cb: (f: File) => void, err?: () => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: FileSystemEntryLike[]) => void, err?: () => void) => void;
  };
}

async function readEntryFiles(entry: FileSystemEntryLike): Promise<File[]> {
  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (f) => resolve([f]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allEntries: FileSystemEntryLike[] = [];
    while (true) {
      const batch = await new Promise<FileSystemEntryLike[]>((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });
      if (batch.length === 0) break;
      allEntries.push(...batch);
    }
    const nested = await Promise.all(allEntries.map(readEntryFiles));
    return nested.flat();
  }
  return [];
}

async function collectDroppedFiles(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items || []);
  const entries = items
    .map((item) => {
      const getEntry = (
        item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntryLike | null }
      ).webkitGetAsEntry;
      return typeof getEntry === 'function' ? getEntry.call(item) : null;
    })
    .filter((e): e is FileSystemEntryLike => Boolean(e));

  if (entries.length > 0 && entries.some((e) => e.isDirectory)) {
    const nested = await Promise.all(entries.map(readEntryFiles));
    const files = nested.flat();
    if (files.length > 0) return files;
  }
  return Array.from(dt.files || []);
}

function detectImageMime(src: string): string {
  if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) return 'image/jpeg';
  if (src.startsWith('data:image/webp')) return 'image/webp';
  return 'image/png';
}

let initialSeedPromise: Promise<void> | null = null;

async function ensureInitialDemoSeed(): Promise<void> {
  if (!initialSeedPromise) {
    initialSeedPromise = (async () => {
      const demos = await generateDemoTracks();
      for (const item of demos) {
        await saveTrack(item.track, item.blob);
      }
      localStorage.setItem('auraplay_seeded_v1', '1');
    })().catch((err) => {
      initialSeedPromise = null;
      throw err;
    });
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
  const [showCloud, setShowCloud] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [miniMode, setMiniMode] = useState(false);

  // Cloud / Google Drive & Buffering state
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<string | null>(null);
  const [downloadingTrackId, setDownloadingTrackId] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);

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
  const playHistoryRef = useRef<string[]>([]);

  // Attach non-standard folder upload attributes imperatively to avoid React DOM warnings
  useEffect(() => {
    const input = folderInputRef.current;
    if (input) {
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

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
        setCurrentTrackId((prev) => {
          if (prev) return prev;
          setDuration(demos[0].track.duration || 0);
          return demos[0].track.id;
        });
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
      try {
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
          setDuration(storedTracks[0].duration || 0);
          setMediaViewMode(storedTracks[0].mediaType === 'video' ? 'video' : 'song');
        } else {
          const firstRunDone = localStorage.getItem('auraplay_seeded_v1');
          if (!firstRunDone) {
            await ensureInitialDemoSeed();
            const seeded = await getAllTracks();
            if (!active) return;
            setTracks(seeded);
            setPlaybackOrderIds(seeded.map((t) => t.id));
            if (seeded.length > 0) {
              setCurrentTrackId(seeded[0].id);
              setDuration(seeded[0].duration || 0);
            }
          }
        }
      } catch {
        if (active) showToast('Gagal memuat pustaka lokal.');
      }
    })();
    return () => {
      active = false;
    };
  }, [showToast]);

  // Prepare local Blob or Online Stream (Google Drive API v3 / Direct URL) in MediaEngine
  const prepareTrackSource = useCallback(
    async (track: Track): Promise<boolean> => {
      const blob = await getTrackBlob(track.id);
      if (blob) {
        audioEngine.loadBlob(blob, track.coverArt);
        return true;
      }

      if (track.sourceType === 'gdrive' && track.driveFileId) {
        const apiKey = latestRef.current.settings.googleDriveApiKey.trim();
        if (apiKey) {
          const streamUrl = buildGoogleDriveApiStreamUrl(track.driveFileId, apiKey);
          audioEngine.loadUrl(streamUrl, track.coverArt, { preferDirectNoCors: false });
        } else {
          const fallbackUrl = buildGoogleDriveFallbackUrl(track.driveFileId);
          audioEngine.loadUrl(fallbackUrl, track.coverArt, { preferDirectNoCors: true });
        }
        return true;
      }

      if (track.remoteUrl) {
        audioEngine.loadUrl(track.remoteUrl, track.coverArt, { preferDirectNoCors: false });
        return true;
      }

      showToast(`Sumber media untuk "${track.title}" tidak ditemukan.`);
      return false;
    },
    [showToast]
  );

  // Core Play Track Routine
  const loadAndPlayTrack = useCallback(
    async (
      track: Track,
      contextIds?: string[],
      autoPlay = true,
      options?: { recordHistory?: boolean }
    ) => {
      const ready = await prepareTrackSource(track);
      if (!ready) return;

      const prevId = latestRef.current.currentTrack?.id;
      if (options?.recordHistory !== false && prevId && prevId !== track.id) {
        playHistoryRef.current = [...playHistoryRef.current.slice(-49), prevId];
      }

      setCurrentTrackId(track.id);
      setMediaViewMode(track.mediaType === 'video' ? 'video' : 'song');
      if (contextIds && contextIds.length > 0) {
        setPlaybackOrderIds(contextIds);
      }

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
    [prepareTrackSource, settings.playbackRate]
  );

  // Refs for stable audio event listeners
  const latestRef = useRef({
    currentTrack,
    tracks,
    playbackOrderIds,
    priorityQueueIds,
    settings,
    sleepTimer,
    activeView,
  });
  latestRef.current = {
    currentTrack,
    tracks,
    playbackOrderIds,
    priorityQueueIds,
    settings,
    sleepTimer,
    activeView,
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
        setCurrentTime(0);
        await audioEngine.play().catch(() => {});
        return;
      }

      // Priority queue always takes precedence (skip any stale deleted IDs)
      if (pQueue.length > 0) {
        let nextTrk: Track | undefined;
        let consumeCount = 0;
        for (let i = 0; i < pQueue.length; i++) {
          consumeCount = i + 1;
          const found = allTracks.find((t) => t.id === pQueue[i]);
          if (found) {
            nextTrk = found;
            break;
          }
        }
        setPriorityQueueIds(pQueue.slice(consumeCount));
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
    const {
      currentTrack: cur,
      tracks: allTracks,
      playbackOrderIds: order,
      settings: curSettings,
    } = latestRef.current;

    // If more than 3s into current song, restart it
    if (audioEngine.hasLoadedSource() && audioEngine.audio.currentTime > 3) {
      const clamped = audioEngine.seek(0);
      setCurrentTime(clamped);
      return;
    }

    // In shuffle mode, return to previously played track when history exists
    if (curSettings.shuffle && playHistoryRef.current.length > 0) {
      while (playHistoryRef.current.length > 0) {
        const prevId = playHistoryRef.current.pop()!;
        const prevTrk = allTracks.find((t) => t.id === prevId);
        if (prevTrk) {
          await loadAndPlayTrack(prevTrk, undefined, true, { recordHistory: false });
          return;
        }
      }
    }

    const validOrder = order.filter((id) => allTracks.some((t) => t.id === id));
    const pool = validOrder.length > 0 ? validOrder : allTracks.map((t) => t.id);
    if (pool.length === 0) return;

    const curIdx = cur ? pool.indexOf(cur.id) : 0;
    const prevIdx = curIdx > 0 ? curIdx - 1 : pool.length - 1;
    const prevTrk = allTracks.find((t) => t.id === pool[prevIdx]);
    if (prevTrk) {
      await loadAndPlayTrack(prevTrk, undefined, true, { recordHistory: false });
    }
  }, [loadAndPlayTrack]);

  const playCurrent = useCallback(async () => {
    if (!currentTrack) {
      if (tracks.length > 0) {
        await loadAndPlayTrack(tracks[0], tracks.map((t) => t.id));
      }
      return;
    }

    if (!audioEngine.hasLoadedSource()) {
      await loadAndPlayTrack(currentTrack);
      return;
    }

    try {
      audioEngine.resetFade();
      await audioEngine.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [currentTrack, tracks, loadAndPlayTrack]);

  const pauseCurrent = useCallback(() => {
    audioEngine.pause();
    setIsPlaying(false);
  }, []);

  const togglePlayPause = useCallback(async () => {
    if (isPlaying && audioEngine.hasLoadedSource()) {
      pauseCurrent();
    } else {
      await playCurrent();
    }
  }, [isPlaying, pauseCurrent, playCurrent]);

  // Subscribe to dual-pipeline AudioEngine events
  useEffect(() => {
    return audioEngine.subscribe({
      onTimeUpdate: (time) => setCurrentTime(time),
      onLoadedMetadata: (dur, vw, vh) => {
        if (dur > 0) setDuration(dur);
        const cur = latestRef.current.currentTrack;
        if (!cur) return;

        const needsDuration = (!cur.duration || cur.duration <= 0) && dur > 0;
        const needsVideoDims = Boolean(
          vw && vh && (!cur.videoWidth || !cur.videoHeight || cur.mediaType !== 'video')
        );
        if (needsDuration || needsVideoDims) {
          const healed: Track = {
            ...cur,
            duration: needsDuration ? dur : cur.duration,
            mediaType: vw && vh ? 'video' : cur.mediaType,
            videoWidth: vw || cur.videoWidth,
            videoHeight: vh || cur.videoHeight,
          };
          if (vw && vh && cur.mediaType !== 'video') {
            setMediaViewMode('video');
          }
          setTracks((prev) => prev.map((t) => (t.id === cur.id ? healed : t)));
          void updateTrackMeta(healed).catch(() => {});
        }
      },
      onPlay: () => setIsPlaying(true),
      onPause: () => setIsPlaying(false),
      onEnded: () => {
        void playNextTrack(true);
      },
      onError: (msg) => showToast(msg),
      onBufferingChange: (buf) => setIsBuffering(buf),
    });
  }, [playNextTrack, showToast]);

  // OS Media Session Integration (Android/iOS Lock Screen, Bluetooth & Windows flyout)
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!currentTrack) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // ignore
      }
      return;
    }

    try {
      const isRasterCover =
        currentTrack.coverArt && !currentTrack.coverArt.startsWith('data:image/svg');
      const fallbackIconUrl = new URL('./icons/icon-512.png', window.location.href).href;
      const artwork: MediaImage[] = isRasterCover
        ? [
            {
              src: currentTrack.coverArt!,
              sizes: '512x512',
              type: detectImageMime(currentTrack.coverArt!),
            },
            { src: fallbackIconUrl, sizes: '512x512', type: 'image/png' },
          ]
        : [
            { src: fallbackIconUrl, sizes: '512x512', type: 'image/png' },
            {
              src: new URL('./icons/icon-192.png', window.location.href).href,
              sizes: '192x192',
              type: 'image/png',
            },
          ];

      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork,
      });
      navigator.mediaSession.setActionHandler('play', () => void playCurrent());
      navigator.mediaSession.setActionHandler('pause', () => pauseCurrent());
      navigator.mediaSession.setActionHandler('stop', () => {
        pauseCurrent();
        const clamped = audioEngine.seek(0);
        setCurrentTime(clamped);
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => void playPrevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => void playNextTrack(false));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          const clamped = audioEngine.seek(details.seekTime);
          setCurrentTime(clamped);
        }
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = details.seekOffset || 10;
        const clamped = audioEngine.seek(Math.max(0, audioEngine.audio.currentTime - offset));
        setCurrentTime(clamped);
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = details.seekOffset || 10;
        const clamped = audioEngine.seek(audioEngine.audio.currentTime + offset);
        setCurrentTime(clamped);
      });
      audioEngine.syncMediaPosition();
    } catch {
      // ignore unsupported mediaSession actions
    }
  }, [currentTrack, playCurrent, pauseCurrent, playPrevTrack, playNextTrack]);

  // Wall-clock Sleep Timer countdown (pure state updates, stays accurate when screen is locked)
  useEffect(() => {
    if (!sleepTimer.active || sleepTimer.mode !== 'duration') return;
    let resetFadeTimeout: number | null = null;

    const tick = () => {
      const cur = latestRef.current.sleepTimer;
      if (!cur.active || cur.mode !== 'duration') return;

      const remaining = cur.endTimestamp
        ? Math.max(0, Math.ceil((cur.endTimestamp - Date.now()) / 1000))
        : Math.max(0, cur.remainingSec - 1);

      if (remaining <= 5 && remaining > 0) {
        audioEngine.setFadeMultiplier(remaining / 5, 0.9);
      }

      if (remaining <= 0) {
        audioEngine.pause();
        setIsPlaying(false);
        resetFadeTimeout = window.setTimeout(() => audioEngine.resetFade(), 120);
        showToast('Sleep Timer selesai — musik dijeda');
        setSleepTimer({ active: false, mode: 'duration', remainingSec: 0, totalSec: 0 });
        return;
      }

      if (remaining !== cur.remainingSec) {
        setSleepTimer((prev) =>
          prev.active && prev.mode === 'duration' ? { ...prev, remainingSec: remaining } : prev
        );
      }
    };

    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      if (resetFadeTimeout !== null) window.clearTimeout(resetFadeTimeout);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [sleepTimer.active, sleepTimer.mode, showToast]);

  // File & Folder Import Handler (supports pairing .mp3/.mp4 + .lrc!)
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
          try {
            const text = await lf.text();
            lrcMap.set(stripExtension(lf.name).toLowerCase(), text);
          } catch {
            // skip unreadable lrc file
          }
        }

        // Case 1: Only .lrc files dropped/selected -> match existing tracks or attach to active track
        if (mediaFiles.length === 0 && lrcFiles.length > 0) {
          let updatedCount = 0;
          const nextTracks = [...latestRef.current.tracks];
          const activeCur = latestRef.current.currentTrack;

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
            } else if (lrcFiles.length === 1 && activeCur) {
              const curIdx = nextTracks.findIndex((t) => t.id === activeCur.id);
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
        const matchedLrcKeys = new Set<string>();
        let failedCount = 0;
        let quotaExceeded = false;
        const baseNow = Date.now();

        for (let i = 0; i < mediaFiles.length; i++) {
          const file = mediaFiles[i];
          try {
            const base = stripExtension(file.name).toLowerCase();
            const pairedLrc = lrcMap.get(base);
            if (pairedLrc !== undefined) matchedLrcKeys.add(base);
            const meta = await extractTrackMetadata(file, pairedLrc, baseNow + i);
            await saveTrack(meta, file);
            newlyAdded.push(meta);
          } catch (err) {
            failedCount++;
            if (err instanceof DOMException && err.name === 'QuotaExceededError') {
              quotaExceeded = true;
              break;
            }
          }
        }

        // Also pair any remaining .lrc files against existing tracks
        let extraLyricsMatched = 0;
        if (lrcMap.size > matchedLrcKeys.size) {
          const existing = await getAllTracks();
          for (const [base, text] of lrcMap.entries()) {
            if (matchedLrcKeys.has(base)) continue;
            const target = existing.find(
              (t) =>
                stripExtension(t.fileName).toLowerCase() === base ||
                t.title.toLowerCase() === base
            );
            if (target) {
              await updateTrackMeta({ ...target, lyrics: text });
              extraLyricsMatched++;
            }
          }
        }

        const refreshed = await getAllTracks();
        setTracks(refreshed);
        setPlaybackOrderIds((prev) =>
          prev.length === 0 || latestRef.current.activeView === 'library'
            ? refreshed.map((t) => t.id)
            : prev
        );
        if (!latestRef.current.currentTrack && newlyAdded.length > 0) {
          await loadAndPlayTrack(newlyAdded[0], refreshed.map((t) => t.id), false);
        }

        if (quotaExceeded) {
          showToast(
            newlyAdded.length > 0
              ? `Penyimpanan browser penuh! Hanya ${newlyAdded.length} file berhasil disimpan.`
              : 'Penyimpanan browser penuh — hapus beberapa file besar terlebih dahulu.'
          );
          return;
        }

        if (newlyAdded.length === 0 && extraLyricsMatched === 0) {
          showToast('File gagal diimpor. Pastikan file tidak rusak.');
          return;
        }

        const vidCount = newlyAdded.filter((t) => t.mediaType === 'video').length;
        const audCount = newlyAdded.length - vidCount;
        let summary =
          vidCount > 0 && audCount > 0
            ? `${audCount} audio & ${vidCount} video MP4 ditambahkan!`
            : vidCount > 0
              ? `${vidCount} video MP4 berhasil ditambahkan!`
              : `${audCount} lagu berhasil ditambahkan ke pustaka!`;
        if (extraLyricsMatched > 0) {
          summary += ` (+${extraLyricsMatched} lirik)`;
        }
        if (failedCount > 0) {
          summary += ` (${failedCount} gagal)`;
        }
        showToast(summary);
      } catch {
        showToast('Sebagian file gagal diimpor.');
      } finally {
        setImporting(false);
      }
    },
    [loadAndPlayTrack, showToast]
  );

  // Window Drag & Drop Events (supports dropping individual files or entire folders)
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
      if (e.dataTransfer) {
        void collectDroppedFiles(e.dataTransfer).then((dropped) => {
          if (dropped.length > 0) void handleImportFiles(dropped);
        });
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
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const inputType =
        target instanceof HTMLInputElement ? target.type.toLowerCase() : '';
      const isRangeInput = tag === 'INPUT' && inputType === 'range';
      const isTextTyping =
        (tag === 'INPUT' &&
          !['range', 'button', 'checkbox', 'radio', 'submit', 'reset'].includes(inputType)) ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (showCloud && !cloudSyncing) setShowCloud(false);
        else if (showEq) setShowEq(false);
        else if (showSleepTimer) setShowSleepTimer(false);
        else if (showShortcuts) setShowShortcuts(false);
        else if (showInstall) setShowInstall(false);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
        else if (fullscreen) setFullscreen(false);
        else if (miniMode) setMiniMode(false);
        return;
      }

      if (isTextTyping) return;
      // Never hijack browser/OS shortcuts like Ctrl+R, Ctrl+F, Ctrl+P, Ctrl+S, Cmd+L
      if (e.ctrlKey || e.metaKey || e.altKey) return;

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
        if (isRangeInput) return;
        e.preventDefault();
        if (!latestRef.current.currentTrack || !audioEngine.hasLoadedSource()) return;
        const clamped = audioEngine.seek(audioEngine.audio.currentTime + 5);
        setCurrentTime(clamped);
      } else if (e.key === 'ArrowLeft') {
        if (isRangeInput) return;
        e.preventDefault();
        if (!latestRef.current.currentTrack || !audioEngine.hasLoadedSource()) return;
        const clamped = audioEngine.seek(Math.max(0, audioEngine.audio.currentTime - 5));
        setCurrentTime(clamped);
      } else if (e.key === 'ArrowUp') {
        if (isRangeInput) return;
        e.preventDefault();
        setSettings((p) => ({
          ...p,
          muted: false,
          volume: Math.min(1, +(p.volume + 0.05).toFixed(2)),
        }));
      } else if (e.key === 'ArrowDown') {
        if (isRangeInput) return;
        e.preventDefault();
        setSettings((p) => {
          const nextVol = Math.max(0, +(p.volume - 0.05).toFixed(2));
          return { ...p, volume: nextVol, muted: nextVol === 0 };
        });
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
      } else if (e.key.toLowerCase() === 'g') {
        setShowCloud((v) => !v);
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
    showCloud,
    cloudSyncing,
    showEq,
    showSleepTimer,
    showShortcuts,
    showInstall,
    mobileMenuOpen,
    fullscreen,
    miniMode,
    togglePlayPause,
    playNextTrack,
    playPrevTrack,
  ]);

  // Google Drive & Direct URL Cloud Handlers
  const mergeAndSaveCloudTracks = useCallback(
    async (incoming: Track[], folder?: DriveFolderSource, pruneMissingInFolder = false) => {
      const existingTracks = await getAllTracks();
      const existingMap = new Map(existingTracks.map((t) => [t.id, t]));

      const merged: Track[] = incoming.map((t) => {
        const prev = existingMap.get(t.id);
        if (!prev) return t;
        return {
          ...t,
          duration: prev.duration > 0 ? prev.duration : t.duration,
          coverArt: prev.coverArt || t.coverArt,
          palette: prev.coverArt && prev.palette ? prev.palette : t.palette,
          lyrics: prev.lyrics || t.lyrics,
          videoWidth: prev.videoWidth || t.videoWidth,
          videoHeight: prev.videoHeight || t.videoHeight,
          isOfflineCached: prev.isOfflineCached,
          addedAt: prev.addedAt || t.addedAt,
        };
      });

      if (pruneMissingInFolder && folder) {
        const incomingSet = new Set(incoming.map((t) => t.id));
        const removedFromDrive = existingTracks.filter(
          (t) =>
            t.driveFolderId === folder.id &&
            !incomingSet.has(t.id) &&
            !t.isOfflineCached
        );
        for (const rem of removedFromDrive) {
          await deleteTrackFromDb(rem.id);
        }
      }

      await saveTracksMetaBatch(merged);

      if (folder) {
        setSettings((prev) => {
          const others = prev.driveFolders.filter((f) => f.id !== folder.id);
          return { ...prev, driveFolders: [folder, ...others] };
        });
      }

      const refreshed = await getAllTracks();
      setTracks(refreshed);
      setPlaybackOrderIds((prev) =>
        prev.length === 0 ||
        latestRef.current.activeView === 'library' ||
        latestRef.current.activeView === 'cloud'
          ? refreshed.map((t) => t.id)
          : prev
      );
      return refreshed;
    },
    []
  );

  const handleImportDriveLink = useCallback(
    async (link: string, apiKey: string): Promise<boolean> => {
      setCloudSyncing(true);
      setCloudSyncStatus('Menghubungkan ke Google Drive...');
      try {
        const result = await fetchGoogleDriveItems(link, apiKey, (msg) =>
          setCloudSyncStatus(msg)
        );
        const refreshed = await mergeAndSaveCloudTracks(result.tracks, result.folder, true);

        if (result.kind === 'file' && result.tracks[0]) {
          const target =
            refreshed.find((t) => t.id === result.tracks[0].id) || result.tracks[0];
          await loadAndPlayTrack(target, refreshed.map((t) => t.id), true);
          showToast(
            result.usedKeylessFallback
              ? 'Memutar dari Drive (tambahkan API Key jika gagal atau untuk Equalizer)'
              : `"${target.title}" siap diputar online dari Google Drive!`
          );
          setShowCloud(false);
        } else if (result.folder) {
          setActiveView('cloud');
          if (!latestRef.current.currentTrack && result.tracks[0]) {
            await loadAndPlayTrack(result.tracks[0], result.tracks.map((t) => t.id), false);
          }
          showToast(
            `Folder "${result.folder.name}" tersinkron (${result.tracks.length} media online)!`
          );
          setShowCloud(false);
        }
        return true;
      } finally {
        setCloudSyncing(false);
        setCloudSyncStatus(null);
      }
    },
    [mergeAndSaveCloudTracks, loadAndPlayTrack, showToast]
  );

  const handleResyncDriveFolder = useCallback(
    async (folder: DriveFolderSource) => {
      const apiKey = latestRef.current.settings.googleDriveApiKey;
      const folderUrl = `https://drive.google.com/drive/folders/${folder.id}${
        folder.resourceKey ? `?resourcekey=${folder.resourceKey}` : ''
      }`;
      setCloudSyncing(true);
      setCloudSyncStatus(`Menyinkronkan ulang "${folder.name}"...`);
      try {
        const result = await fetchGoogleDriveItems(folderUrl, apiKey, (msg) =>
          setCloudSyncStatus(msg)
        );
        await mergeAndSaveCloudTracks(result.tracks, result.folder, true);
        showToast(`Folder "${folder.name}" diperbarui (${result.tracks.length} media)!`);
      } finally {
        setCloudSyncing(false);
        setCloudSyncStatus(null);
      }
    },
    [mergeAndSaveCloudTracks, showToast]
  );

  const handleRemoveDriveFolder = useCallback(
    async (folder: DriveFolderSource) => {
      const toRemove = latestRef.current.tracks.filter(
        (t) => t.driveFolderId === folder.id && !t.isOfflineCached
      );
      const removeIds = new Set(toRemove.map((t) => t.id));
      for (const id of removeIds) {
        await deleteTrackFromDb(id);
      }

      setSettings((prev) => ({
        ...prev,
        driveFolders: prev.driveFolders.filter((f) => f.id !== folder.id),
        favoriteIds: prev.favoriteIds.filter((id) => !removeIds.has(id)),
        recentIds: prev.recentIds.filter((id) => !removeIds.has(id)),
      }));

      const refreshed = await getAllTracks();
      setTracks(refreshed);
      setPlaybackOrderIds((prev) => prev.filter((id) => !removeIds.has(id)));
      setPriorityQueueIds((prev) => prev.filter((id) => !removeIds.has(id)));

      if (currentTrackId && removeIds.has(currentTrackId)) {
        audioEngine.clear();
        setIsPlaying(false);
        setCurrentTrackId(null);
        setCurrentTime(0);
        setDuration(0);
      }
      showToast(`Folder "${folder.name}" dilepas dari pustaka`);
    },
    [currentTrackId, showToast]
  );

  const handleAddDirectUrl = useCallback(
    async (
      url: string,
      title: string,
      artist: string,
      forcedType: 'auto' | 'audio' | 'video'
    ): Promise<boolean> => {
      const track = createDirectUrlTrack(url, title, artist, forcedType);
      await updateTrackMeta(track);
      const refreshed = await getAllTracks();
      setTracks(refreshed);
      await loadAndPlayTrack(track, refreshed.map((t) => t.id), true);
      showToast(`Memutar stream online: "${track.title}"`);
      return true;
    },
    [loadAndPlayTrack, showToast]
  );

  const handleSaveTrackOffline = useCallback(
    async (track: Track) => {
      if (downloadingTrackId) return;
      setDownloadingTrackId(track.id);
      showToast(`Mengunduh "${track.title}" untuk pemutaran offline...`);
      try {
        const blob = await downloadRemoteTrackBlob(
          track,
          latestRef.current.settings.googleDriveApiKey
        );
        const fileObj = new File([blob], track.fileName, {
          type: blob.type || track.mimeType || 'audio/mpeg',
        });
        const enriched = await extractTrackMetadata(fileObj, track.lyrics, track.addedAt);
        const savedTrack: Track = {
          ...track,
          duration: enriched.duration || track.duration,
          coverArt: track.coverArt || enriched.coverArt,
          palette: track.coverArt && track.palette ? track.palette : enriched.palette,
          lyrics: track.lyrics || enriched.lyrics,
          videoWidth: enriched.videoWidth || track.videoWidth,
          videoHeight: enriched.videoHeight || track.videoHeight,
          fileSize: blob.size || track.fileSize,
          isOfflineCached: true,
        };
        await saveTrackOfflineBlob(savedTrack, blob);
        setTracks((prev) => prev.map((t) => (t.id === track.id ? savedTrack : t)));
        showToast(`"${track.title}" berhasil disimpan untuk offline!`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan file secara offline.');
      } finally {
        setDownloadingTrackId(null);
      }
    },
    [downloadingTrackId, showToast]
  );

  const handleRemoveTrackOffline = useCallback(
    async (track: Track) => {
      try {
        const updated = await deleteTrackBlobOnly(track);
        setTracks((prev) => prev.map((t) => (t.id === track.id ? updated : t)));
        showToast(`File offline dihapus — "${track.title}" tetap bisa diputar online.`);
      } catch {
        showToast('Gagal menghapus file offline.');
      }
    },
    [showToast]
  );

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
    setPlaybackOrderIds((prev) => prev.filter((id) => id !== trackId));
    setPriorityQueueIds((prev) => prev.filter((id) => id !== trackId));
    playHistoryRef.current = playHistoryRef.current.filter((id) => id !== trackId);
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
      audioEngine.clear();
      setIsPlaying(false);
      setCurrentTrackId(null);
      setCurrentTime(0);
      setDuration(0);
    }
    showToast('Media dihapus dari pustaka');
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

  const cloudTracksCount = useMemo(
    () => tracks.filter((t) => t.sourceType === 'gdrive' || t.sourceType === 'url').length,
    [tracks]
  );

  const displayedTracks = useMemo(() => {
    let base: Track[] = [];
    if (activeView === 'library') {
      base = [...tracks];
      if (mediaFilter === 'audio') base = base.filter((t) => t.mediaType !== 'video');
      else if (mediaFilter === 'video') base = base.filter((t) => t.mediaType === 'video');
    } else if (activeView === 'cloud') {
      base = tracks.filter((t) => t.sourceType === 'gdrive' || t.sourceType === 'url');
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
    if (
      activeView === 'library' ||
      activeView === 'cloud' ||
      activeView === 'videos' ||
      activeView === 'favorites'
    ) {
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
        title: 'Semua Media (Lokal & Cloud)',
        sub: `${displayedTracks.length} item di pustaka (file lokal & streaming Google Drive / URL)`,
        emptyTitle: 'Pustaka Musik & Video Kosong',
        emptySub:
          'Pilih file MP3/MP4 lokal, hubungkan Folder Google Drive untuk streaming online, atau coba 3 lagu demo.',
      };
    if (activeView === 'cloud')
      return {
        title: 'Google Drive & Streaming Online',
        sub: `${displayedTracks.length} media online • Streaming langsung hemat memori & bisa disimpan offline`,
        emptyTitle: 'Belum Ada Lagu Google Drive / Online',
        emptySub:
          'Hubungkan Folder atau File Google Drive maupun link URL langsung untuk memutar koleksi musik & video MP4 secara online.',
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
        'Buka "Semua Media", klik ikon titik tiga (⋯) pada lagu pilihanmu, lalu pilih "Tambah ke Playlist".',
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
    if (!currentTrack) return;
    if (!audioEngine.hasLoadedSource()) {
      setCurrentTime(time);
      void (async () => {
        const ready = await prepareTrackSource(currentTrack);
        if (!ready) return;
        audioEngine.setPlaybackRate(settings.playbackRate);
        const clamped = audioEngine.seek(time);
        setCurrentTime(clamped);
      })();
      return;
    }
    const clamped = audioEngine.seek(time);
    setCurrentTime(clamped);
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
              cloudCount={cloudTracksCount}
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
              onOpenCloud={() => setShowCloud(true)}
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
                  {(activeView === 'library' ||
                    activeView === 'cloud' ||
                    activeView === 'videos' ||
                    activeView === 'favorites') && (
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortBy)}
                      className="glass-select"
                      aria-label="Urutkan media"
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
                    className={`chip-pill ${settings.driveFolders.length > 0 ? 'active' : ''}`}
                    onClick={() => setShowCloud(true)}
                    title="Google Drive & Streaming Online (G)"
                    style={{ padding: '6px 10px' }}
                  >
                    <Cloud size={13} />
                    <span className="hide-xs">Drive</span>
                  </button>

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
                        <span className={`live-dot ${isPlaying || isBuffering ? 'pulsing' : ''}`} />
                        {isBuffering
                          ? 'Memuat Stream...'
                          : isPlaying
                            ? 'Sedang Diputar'
                            : 'Siap Diputar'}
                        {currentTrack.mediaType === 'video' ? ' • Video MP4' : ' • Audio'}
                        {currentTrack.sourceType === 'gdrive'
                          ? currentTrack.isOfflineCached
                            ? ' • Drive Offline'
                            : ' • Google Drive'
                          : currentTrack.sourceType === 'url'
                            ? ' • Stream Online'
                            : ''}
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
                    {activeView === 'cloud' && (
                      <button
                        className="glass-btn"
                        style={{ padding: '7px 12px', fontSize: 12 }}
                        onClick={() => setShowCloud(true)}
                      >
                        <Cloud size={14} style={{ color: 'var(--accent-secondary)' }} /> Tambah /
                        Sinkron Drive
                      </button>
                    )}

                    {(activeView === 'library' || activeView === 'cloud') && (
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
                  showImportCtas={
                    activeView === 'library' || activeView === 'cloud' || activeView === 'videos'
                  }
                  showDemoCta={activeView === 'library' && !hasDemoTracks}
                  isSearchActive={searchQuery.trim().length > 0}
                  downloadingTrackId={downloadingTrackId}
                  onClearSearch={() => setSearchQuery('')}
                  onPlayTrack={(track) =>
                    void loadAndPlayTrack(
                      track,
                      activeView === 'queue' ? undefined : displayedTracks.map((t) => t.id)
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
                  onSaveTrackOffline={(track) => void handleSaveTrackOffline(track)}
                  onRemoveTrackOffline={(track) => void handleRemoveTrackOffline(track)}
                  onDeleteTrack={(id) => void handleDeleteTrack(id)}
                  onPickFiles={() => fileInputRef.current?.click()}
                  onPickFolder={() => folderInputRef.current?.click()}
                  onOpenCloud={() => setShowCloud(true)}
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
                      downloadingTrackId={downloadingTrackId}
                      onPlayTrack={(t) => void loadAndPlayTrack(t)}
                      onSaveTrackOffline={(t) => void handleSaveTrackOffline(t)}
                      onRemoveTrackOffline={(t) => void handleRemoveTrackOffline(t)}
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
          downloadingTrackId={downloadingTrackId}
          onSaveTrackOffline={(t) => void handleSaveTrackOffline(t)}
          onRemoveTrackOffline={(t) => void handleRemoveTrackOffline(t)}
        />
      )}

      {/* Google Drive & Direct Online URL Streaming Modal */}
      {showCloud && (
        <CloudDriveModal
          apiKey={settings.googleDriveApiKey}
          driveFolders={settings.driveFolders}
          syncing={cloudSyncing}
          syncStatus={cloudSyncStatus}
          onSaveApiKey={(key) =>
            setSettings((prev) =>
              prev.googleDriveApiKey === key ? prev : { ...prev, googleDriveApiKey: key }
            )
          }
          onImportDriveLink={handleImportDriveLink}
          onResyncFolder={handleResyncDriveFolder}
          onRemoveFolder={handleRemoveDriveFolder}
          onAddDirectUrl={handleAddDirectUrl}
          onClose={() => setShowCloud(false)}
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
          onAddMinutes={(min) => {
            audioEngine.resetFade();
            setSleepTimer((prev) => {
              const extra = min * 60;
              const baseEnd = prev.endTimestamp || Date.now() + prev.remainingSec * 1000;
              return {
                ...prev,
                remainingSec: prev.remainingSec + extra,
                totalSec: prev.totalSec + extra,
                endTimestamp: baseEnd + extra * 1000,
              };
            });
          }}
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
