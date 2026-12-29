import type { AppSettings, DriveFolderSource, Playlist, Track } from '../types';

const DB_NAME = 'AuraPlayMP3DB';
const DB_VERSION = 1;
const TRACKS_STORE = 'tracks';
const BLOBS_STORE = 'blobs';
const PLAYLISTS_STORE = 'playlists';
const SETTINGS_KEY = 'auraplay_settings_v1';

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export const DEFAULT_SETTINGS: AppSettings = {
  volume: 0.82,
  muted: false,
  shuffle: false,
  repeat: 'all',
  playbackRate: 1,
  visualizerMode: 'bars',
  visualizerEnabled: true,
  // Auto-enable native background-safe pipeline on iOS so audio never suspends on lock screen
  backgroundSafeMode: isIOSDevice(),
  eq: {
    enabled: true,
    preset: 'Flat',
    preamp: 0,
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  favoriteIds: [],
  recentIds: [],
  googleDriveApiKey: '',
  driveFolders: [],
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TRACKS_STORE)) {
        db.createObjectStore(TRACKS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        db.createObjectStore(BLOBS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PLAYLISTS_STORE)) {
        db.createObjectStore(PLAYLISTS_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB blocked'));
    };
  });
  return dbPromise;
}

export async function getAllTracks(): Promise<Track[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TRACKS_STORE, 'readonly');
      const req = tx.objectStore(TRACKS_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result as Track[]) || [];
        list.sort((a, b) => b.addedAt - a.addedAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveTrack(track: Track, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
    tx.objectStore(TRACKS_STORE).put(track);
    tx.objectStore(BLOBS_STORE).put({ id: track.id, blob });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateTrackMeta(track: Track): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readwrite');
    tx.objectStore(TRACKS_STORE).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveTracksMetaBatch(tracks: Track[]): Promise<void> {
  if (tracks.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readwrite');
    const store = tx.objectStore(TRACKS_STORE);
    for (const track of tracks) {
      store.put(track);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveTrackOfflineBlob(track: Track, blob: Blob): Promise<void> {
  const updated: Track = { ...track, isOfflineCached: true, fileSize: blob.size || track.fileSize };
  return saveTrack(updated, blob);
}

export async function deleteTrackBlobOnly(track: Track): Promise<Track> {
  const updated: Track = { ...track, isOfflineCached: false };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
    tx.objectStore(TRACKS_STORE).put(updated);
    tx.objectStore(BLOBS_STORE).delete(track.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return updated;
}

export async function getTrackBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(BLOBS_STORE, 'readonly');
      const req = tx.objectStore(BLOBS_STORE).get(id);
      req.onsuccess = () => {
        const rec = req.result as { id: string; blob: Blob } | undefined;
        resolve(rec?.blob ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteTrackFromDb(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
    tx.objectStore(TRACKS_STORE).delete(id);
    tx.objectStore(BLOBS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PLAYLISTS_STORE, 'readonly');
      const req = tx.objectStore(PLAYLISTS_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result as Playlist[]) || [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, 'readwrite');
    tx.objectStore(PLAYLISTS_STORE).put(playlist);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deletePlaylistFromDb(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, 'readwrite');
    tx.objectStore(PLAYLISTS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        eq: { ...DEFAULT_SETTINGS.eq, gains: [...DEFAULT_SETTINGS.eq.gains] },
      };
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const validRepeat =
      parsed.repeat === 'off' || parsed.repeat === 'all' || parsed.repeat === 'one'
        ? parsed.repeat
        : DEFAULT_SETTINGS.repeat;
    const validViz =
      parsed.visualizerMode === 'bars' ||
      parsed.visualizerMode === 'radial' ||
      parsed.visualizerMode === 'wave'
        ? parsed.visualizerMode
        : DEFAULT_SETTINGS.visualizerMode;
    const safeVolume =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : DEFAULT_SETTINGS.volume;
    const safeRate =
      typeof parsed.playbackRate === 'number' && Number.isFinite(parsed.playbackRate)
        ? Math.max(0.5, Math.min(2, parsed.playbackRate))
        : DEFAULT_SETTINGS.playbackRate;
    const safePreamp =
      typeof parsed.eq?.preamp === 'number' && Number.isFinite(parsed.eq.preamp)
        ? Math.max(-12, Math.min(12, parsed.eq.preamp))
        : DEFAULT_SETTINGS.eq.preamp;
    const safeGains =
      Array.isArray(parsed.eq?.gains) && parsed.eq.gains.length === 10
        ? parsed.eq.gains.map((g) =>
            typeof g === 'number' && Number.isFinite(g) ? Math.max(-12, Math.min(12, g)) : 0
          )
        : [...DEFAULT_SETTINGS.eq.gains];

    return {
      ...DEFAULT_SETTINGS,
      volume: safeVolume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      shuffle: typeof parsed.shuffle === 'boolean' ? parsed.shuffle : DEFAULT_SETTINGS.shuffle,
      repeat: validRepeat,
      playbackRate: safeRate,
      visualizerMode: validViz,
      visualizerEnabled:
        typeof parsed.visualizerEnabled === 'boolean'
          ? parsed.visualizerEnabled
          : DEFAULT_SETTINGS.visualizerEnabled,
      backgroundSafeMode:
        typeof parsed.backgroundSafeMode === 'boolean'
          ? parsed.backgroundSafeMode
          : DEFAULT_SETTINGS.backgroundSafeMode,
      eq: {
        enabled:
          typeof parsed.eq?.enabled === 'boolean'
            ? parsed.eq.enabled
            : DEFAULT_SETTINGS.eq.enabled,
        preset:
          typeof parsed.eq?.preset === 'string' && parsed.eq.preset.trim()
            ? parsed.eq.preset
            : DEFAULT_SETTINGS.eq.preset,
        preamp: safePreamp,
        gains: safeGains,
      },
      favoriteIds: Array.isArray(parsed.favoriteIds)
        ? parsed.favoriteIds.filter((id): id is string => typeof id === 'string')
        : [],
      recentIds: Array.isArray(parsed.recentIds)
        ? parsed.recentIds.filter((id): id is string => typeof id === 'string')
        : [],
      googleDriveApiKey:
        typeof parsed.googleDriveApiKey === 'string' ? parsed.googleDriveApiKey.trim() : '',
      driveFolders: Array.isArray(parsed.driveFolders)
        ? parsed.driveFolders.filter(
            (f): f is DriveFolderSource =>
              Boolean(
                f &&
                  typeof f === 'object' &&
                  typeof f.id === 'string' &&
                  typeof f.name === 'string'
              )
          )
        : [],
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      eq: { ...DEFAULT_SETTINGS.eq, gains: [...DEFAULT_SETTINGS.eq.gains] },
    };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}
