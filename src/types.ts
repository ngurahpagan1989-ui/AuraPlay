export interface AdaptivePalette {
  primary: string;
  secondary: string;
  tertiary: string;
  primaryRgb: string;
  secondaryRgb: string;
  tertiaryRgb: string;
}

export type MediaType = 'audio' | 'video';
export type MediaViewMode = 'song' | 'video';
export type MediaFilter = 'all' | 'audio' | 'video';
export type TrackSourceType = 'local' | 'gdrive' | 'url';

export interface DriveFolderSource {
  id: string;
  name: string;
  resourceKey?: string;
  trackCount: number;
  lastSyncedAt: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  fileName: string;
  mediaType?: MediaType;
  videoWidth?: number;
  videoHeight?: number;
  coverArt?: string;
  palette?: AdaptivePalette;
  lyrics?: string;
  addedAt: number;
  isDemo?: boolean;
  fileSize?: number;
  mimeType?: string;
  sourceType?: TrackSourceType;
  remoteUrl?: string;
  driveFileId?: string;
  driveResourceKey?: string;
  driveFolderId?: string;
  isOfflineCached?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  createdAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';
export type SortBy = 'added' | 'title' | 'artist' | 'duration';
export type VisualizerMode = 'bars' | 'radial' | 'wave';
export type NavView =
  | 'library'
  | 'cloud'
  | 'videos'
  | 'favorites'
  | 'recent'
  | 'queue'
  | `playlist:${string}`;

export interface EqState {
  enabled: boolean;
  preset: string;
  preamp: number;
  gains: number[];
}

export interface LrcLine {
  time: number;
  text: string;
}

export interface SleepTimerState {
  active: boolean;
  mode: 'duration' | 'end-of-track';
  remainingSec: number;
  totalSec: number;
  endTimestamp?: number;
}

export interface AppSettings {
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  visualizerMode: VisualizerMode;
  visualizerEnabled: boolean;
  backgroundSafeMode: boolean;
  eq: EqState;
  favoriteIds: string[];
  recentIds: string[];
  googleDriveApiKey: string;
  driveFolders: DriveFolderSource[];
}
