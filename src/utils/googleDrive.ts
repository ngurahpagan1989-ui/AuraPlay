import type { DriveFolderSource, MediaType, Track } from '../types';
import { getSeededPalette } from './colorExtract';
import { getFileExtension, parseFilenameFallback, stripExtension } from './metadata';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']);
const VIDEO_EXTS = new Set(['mp4', 'm4v', 'webm', 'mov', 'ogv', 'mkv']);

export interface ParsedDriveLink {
  id: string;
  kindHint: 'folder' | 'file' | 'unknown';
  resourceKey?: string;
}

interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  resourceKey?: string;
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

export function parseGoogleDriveInput(raw: string): ParsedDriveLink | null {
  const input = raw.trim();
  if (!input) return null;

  // Raw ID (no slashes or spaces)
  if (/^[a-zA-Z0-9_-]{15,80}$/.test(input)) {
    return { id: input, kindHint: 'unknown' };
  }

  let resourceKey: string | undefined;
  try {
    const url = new URL(input);
    const rk = url.searchParams.get('resourcekey') || url.searchParams.get('resourceKey');
    if (rk && /^[a-zA-Z0-9_-]+$/.test(rk)) {
      resourceKey = rk;
    }

    const host = url.hostname.toLowerCase();
    const isDriveHost =
      host.endsWith('drive.google.com') ||
      host.endsWith('docs.google.com') ||
      host.endsWith('drive.usercontent.google.com');
    if (!isDriveHost) return null;

    const folderMatch = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
    if (folderMatch) {
      return { id: folderMatch[1], kindHint: 'folder', resourceKey };
    }

    if (url.pathname.includes('/folderview')) {
      const idParam = url.searchParams.get('id');
      if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
        return { id: idParam, kindHint: 'folder', resourceKey };
      }
    }

    const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (fileMatch) {
      return { id: fileMatch[1], kindHint: 'file', resourceKey };
    }

    const idParam = url.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
      return { id: idParam, kindHint: 'file', resourceKey };
    }
  } catch {
    // Fallback regex if user pasted partial URL without https://
    const folderMatch = input.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
    if (folderMatch) return { id: folderMatch[1], kindHint: 'folder' };
    const fileMatch = input.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (fileMatch) return { id: fileMatch[1], kindHint: 'file' };
  }

  return null;
}

export function buildGoogleDriveApiStreamUrl(fileId: string, apiKey: string): string {
  const params = new URLSearchParams({
    alt: 'media',
    supportsAllDrives: 'true',
    key: apiKey.trim(),
  });
  return `${DRIVE_API_BASE}/${encodeURIComponent(fileId)}?${params.toString()}`;
}

export function buildGoogleDriveFallbackUrl(fileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
}

function buildResourceKeyHeader(
  id: string,
  resourceKey?: string
): Record<string, string> | undefined {
  if (!resourceKey) return undefined;
  return { 'X-Goog-Drive-Resource-Keys': `${id}/${resourceKey}` };
}

export function translateDriveApiError(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('keyinvalid') || lower.includes('api key not valid')) {
    return 'API Key Google Drive tidak valid. Pastikan seluruh kode API Key (diawali AIza...) disalin dengan benar.';
  }
  if (lower.includes('accessnotconfigured') || lower.includes('google drive api has not been used')) {
    return 'Google Drive API belum diaktifkan di project Google Cloud kamu. Buka Google Cloud Console → Library → cari "Google Drive API" → klik Enable.';
  }
  if (lower.includes('iprefererblocked') || lower.includes('requests from referer')) {
    return 'API Key dibatasi oleh HTTP Referrer. Di Google Cloud Console, tambahkan domain aplikasi ini pada Website Restrictions atau pilih "None".';
  }
  if (status === 404 || lower.includes('notfound') || lower.includes('file not found')) {
    return 'File atau Folder tidak ditemukan (404). Pastikan akses berbagi di Google Drive sudah diatur ke "Siapa saja yang memiliki link" (Anyone with the link).';
  }
  if (
    lower.includes('downloadquotaexceeded') ||
    lower.includes('ratelimitexceeded') ||
    lower.includes('userratelimitexceeded')
  ) {
    return 'Kuota akses Google Drive untuk file ini sedang penuh sementara. Coba lagi beberapa saat lagi.';
  }
  if (status === 403) {
    return 'Akses ditolak oleh Google Drive (403). Pastikan file/folder disetel "Siapa saja yang memiliki link" dan Google Drive API sudah aktif.';
  }
  return `Gagal menghubungi Google Drive (HTTP ${status}). Periksa koneksi internet dan pengaturan link berbagi.`;
}

function classifyDriveMedia(file: DriveApiFile): 'audio' | 'video' | 'lrc' | 'folder' | 'other' {
  const mime = (file.mimeType || '').toLowerCase();
  const ext = getFileExtension(file.name || '');

  if (mime === 'application/vnd.google-apps.folder') return 'folder';
  if (mime.startsWith('application/vnd.google-apps.')) return 'other';
  if (ext === 'lrc') return 'lrc';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  return 'other';
}

async function driveJsonFetch<T>(
  url: string,
  headers?: Record<string, string>
): Promise<T> {
  const res = await fetch(url, headers ? { headers } : undefined);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(translateDriveApiError(res.status, errText));
  }
  return (await res.json()) as T;
}

async function getDriveFileMeta(
  fileId: string,
  apiKey: string,
  resourceKey?: string
): Promise<DriveApiFile> {
  const params = new URLSearchParams({
    fields:
      'id,name,mimeType,size,thumbnailLink,resourceKey,videoMediaMetadata(width,height,durationMillis),shortcutDetails(targetId,targetMimeType)',
    supportsAllDrives: 'true',
    key: apiKey.trim(),
  });
  const url = `${DRIVE_API_BASE}/${encodeURIComponent(fileId)}?${params.toString()}`;
  const file = await driveJsonFetch<DriveApiFile>(url, buildResourceKeyHeader(fileId, resourceKey));

  if (
    file.mimeType === 'application/vnd.google-apps.shortcut' &&
    file.shortcutDetails?.targetId
  ) {
    return getDriveFileMeta(file.shortcutDetails.targetId, apiKey);
  }
  return file;
}

async function listDriveFolderChildren(
  folderId: string,
  apiKey: string,
  resourceKey?: string
): Promise<DriveApiFile[]> {
  const all: DriveApiFile[] = [];
  let pageToken: string | undefined;
  let pages = 0;

  while (pages < 4) {
    pages++;
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields:
        'nextPageToken,files(id,name,mimeType,size,thumbnailLink,resourceKey,videoMediaMetadata(width,height,durationMillis),shortcutDetails(targetId,targetMimeType))',
      pageSize: '1000',
      orderBy: 'name_natural',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      key: apiKey.trim(),
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await driveJsonFetch<{ nextPageToken?: string; files?: DriveApiFile[] }>(
      `${DRIVE_API_BASE}?${params.toString()}`,
      buildResourceKeyHeader(folderId, resourceKey)
    );
    if (Array.isArray(data.files)) {
      all.push(...data.files);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return all;
}

async function fetchDriveLrcText(
  file: DriveApiFile,
  apiKey: string
): Promise<string | undefined> {
  const sizeNum = Number(file.size || 0);
  if (sizeNum > 300 * 1024) return undefined;
  try {
    const res = await fetch(
      buildGoogleDriveApiStreamUrl(file.id, apiKey),
      buildResourceKeyHeader(file.id, file.resourceKey)
        ? { headers: buildResourceKeyHeader(file.id, file.resourceKey) }
        : undefined
    );
    if (!res.ok) return undefined;
    return await res.text();
  } catch {
    return undefined;
  }
}

function driveFileToTrack(
  file: DriveApiFile,
  mediaType: MediaType,
  albumName: string,
  addedAt: number,
  folderId?: string,
  pairedLyrics?: string
): Track {
  const parsedName = parseFilenameFallback(file.name);
  const durMs = Number(file.videoMediaMetadata?.durationMillis || 0);
  const duration = Number.isFinite(durMs) && durMs > 0 ? durMs / 1000 : 0;
  const vw = file.videoMediaMetadata?.width;
  const vh = file.videoMediaMetadata?.height;
  const sizeBytes = Number(file.size || 0);

  return {
    id: `gdrive_${file.id}`,
    title: parsedName.title,
    artist: parsedName.artist,
    album: albumName || (mediaType === 'video' ? 'Google Drive Video' : 'Google Drive Music'),
    duration,
    fileName: file.name,
    mediaType,
    videoWidth: vw && vw > 0 ? vw : undefined,
    videoHeight: vh && vh > 0 ? vh : undefined,
    palette: getSeededPalette(`${parsedName.title}-${parsedName.artist}-${file.id}`),
    lyrics: pairedLyrics,
    addedAt,
    fileSize: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : undefined,
    mimeType: file.mimeType || (mediaType === 'video' ? 'video/mp4' : 'audio/mpeg'),
    sourceType: 'gdrive',
    driveFileId: file.id,
    driveResourceKey: file.resourceKey,
    driveFolderId: folderId,
  };
}

export interface DriveImportResult {
  kind: 'file' | 'folder';
  tracks: Track[];
  folder?: DriveFolderSource;
  usedKeylessFallback?: boolean;
}

export async function fetchGoogleDriveItems(
  rawInput: string,
  apiKey: string,
  onProgress?: (status: string) => void
): Promise<DriveImportResult> {
  const parsed = parseGoogleDriveInput(rawInput);
  if (!parsed) {
    throw new Error(
      'Link Google Drive tidak dikenali. Tempel link berbagi Folder atau File dari Google Drive.'
    );
  }

  const trimmedKey = apiKey.trim();

  // Keyless fallback ONLY for single file links
  if (!trimmedKey) {
    if (parsed.kindHint === 'folder') {
      throw new Error(
        'Untuk membaca isi Folder Google Drive, masukkan Google Drive API Key gratis terlebih dahulu (lihat panduan singkat di bawah).'
      );
    }
    const shortId = parsed.id.slice(0, 6);
    const track: Track = {
      id: `gdrive_${parsed.id}`,
      title: `Google Drive Track (${shortId})`,
      artist: 'Google Drive',
      album: 'Cloud Stream',
      duration: 0,
      fileName: `drive-${shortId}.mp3`,
      mediaType: 'audio',
      palette: getSeededPalette(parsed.id),
      addedAt: Date.now(),
      sourceType: 'gdrive',
      driveFileId: parsed.id,
      driveResourceKey: parsed.resourceKey,
    };
    return { kind: 'file', tracks: [track], usedKeylessFallback: true };
  }

  onProgress?.('Memeriksa informasi link di Google Drive...');
  const rootMeta = await getDriveFileMeta(parsed.id, trimmedKey, parsed.resourceKey);
  const rootKind = classifyDriveMedia(rootMeta);

  if (rootKind === 'audio' || rootKind === 'video') {
    const track = driveFileToTrack(
      rootMeta,
      rootKind,
      rootKind === 'video' ? 'Google Drive Video' : 'Google Drive Music',
      Date.now()
    );
    return { kind: 'file', tracks: [track] };
  }

  if (rootKind !== 'folder') {
    throw new Error(
      `File "${rootMeta.name}" bukan file audio/video yang didukung (${rootMeta.mimeType}). Pilih file MP3/MP4/WAV/FLAC atau link Folder.`
    );
  }

  // Folder scan (root + 1 level of subfolders for Artist/Album structure)
  onProgress?.(`Membaca isi folder "${rootMeta.name}"...`);
  const rootChildren = await listDriveFolderChildren(
    rootMeta.id,
    trimmedKey,
    rootMeta.resourceKey || parsed.resourceKey
  );

  interface ScopedEntry {
    file: DriveApiFile;
    albumName: string;
  }

  const allEntries: ScopedEntry[] = rootChildren.map((f) => ({
    file: f,
    albumName: rootMeta.name,
  }));

  const subfolders = rootChildren
    .filter((f) => classifyDriveMedia(f) === 'folder')
    .slice(0, 20);

  for (let i = 0; i < subfolders.length; i += 4) {
    const batch = subfolders.slice(i, i + 4);
    onProgress?.(
      `Memindai subfolder (${Math.min(i + batch.length, subfolders.length)}/${subfolders.length})...`
    );
    const subResults = await Promise.all(
      batch.map(async (sf) => {
        try {
          const items = await listDriveFolderChildren(sf.id, trimmedKey, sf.resourceKey);
          return items.map((item) => ({ file: item, albumName: sf.name }));
        } catch {
          return [];
        }
      })
    );
    allEntries.push(...subResults.flat());
  }

  // Resolve shortcuts pointing to audio/video inside folder (up to 25 shortcuts)
  const shortcuts = allEntries
    .filter(
      (e) =>
        e.file.mimeType === 'application/vnd.google-apps.shortcut' &&
        e.file.shortcutDetails?.targetId
    )
    .slice(0, 25);

  if (shortcuts.length > 0) {
    const resolved = await Promise.all(
      shortcuts.map(async (s) => {
        try {
          const target = await getDriveFileMeta(s.file.shortcutDetails!.targetId!, trimmedKey);
          return { file: target, albumName: s.albumName };
        } catch {
          return null;
        }
      })
    );
    for (const r of resolved) {
      if (r) allEntries.push(r);
    }
  }

  const mediaEntries: Array<{ file: DriveApiFile; kind: MediaType; albumName: string }> = [];
  const lrcCandidates = new Map<string, DriveApiFile>();

  const seenFileIds = new Set<string>();
  for (const entry of allEntries) {
    const c = classifyDriveMedia(entry.file);
    if (c === 'lrc') {
      lrcCandidates.set(stripExtension(entry.file.name).toLowerCase(), entry.file);
    } else if ((c === 'audio' || c === 'video') && !seenFileIds.has(entry.file.id)) {
      seenFileIds.add(entry.file.id);
      mediaEntries.push({ file: entry.file, kind: c, albumName: entry.albumName });
    }
  }

  if (mediaEntries.length === 0) {
    throw new Error(
      `Folder "${rootMeta.name}" tidak berisi file audio (.mp3, .wav, .flac, .m4a) atau video (.mp4, .webm, .mov).`
    );
  }

  // Fetch matching .lrc files in batches of 4
  const matchedLrcFiles: Array<{ key: string; file: DriveApiFile }> = [];
  for (const m of mediaEntries) {
    const key = stripExtension(m.file.name).toLowerCase();
    const lf = lrcCandidates.get(key);
    if (lf && !matchedLrcFiles.some((x) => x.key === key)) {
      matchedLrcFiles.push({ key, file: lf });
    }
  }

  const lrcTextMap = new Map<string, string>();
  if (matchedLrcFiles.length > 0) {
    onProgress?.(`Memasangkan ${matchedLrcFiles.length} file lirik .lrc...`);
    for (let i = 0; i < matchedLrcFiles.length; i += 4) {
      const batch = matchedLrcFiles.slice(i, i + 4);
      const texts = await Promise.all(
        batch.map(async (item) => ({
          key: item.key,
          text: await fetchDriveLrcText(item.file, trimmedKey),
        }))
      );
      for (const t of texts) {
        if (t.text) lrcTextMap.set(t.key, t.text);
      }
    }
  }

  const baseNow = Date.now();
  // Reverse index offset so first file in natural alphabetical order sits at top when sorted by newest
  const total = mediaEntries.length;
  const tracks = mediaEntries.map((item, idx) => {
    const baseKey = stripExtension(item.file.name).toLowerCase();
    return driveFileToTrack(
      item.file,
      item.kind,
      item.albumName,
      baseNow + (total - idx),
      rootMeta.id,
      lrcTextMap.get(baseKey)
    );
  });

  const folderSource: DriveFolderSource = {
    id: rootMeta.id,
    name: rootMeta.name,
    resourceKey: rootMeta.resourceKey || parsed.resourceKey,
    trackCount: tracks.length,
    lastSyncedAt: Date.now(),
  };

  return {
    kind: 'folder',
    tracks,
    folder: folderSource,
  };
}

export function normalizeDirectMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL harus diawali dengan https:// atau http://');
  }

  // Auto-convert Dropbox share links to direct raw streaming links
  if (parsed.hostname.endsWith('dropbox.com')) {
    parsed.hostname = 'dl.dropboxusercontent.com';
    parsed.searchParams.delete('dl');
    parsed.searchParams.set('raw', '1');
    return parsed.toString();
  }

  return parsed.toString();
}

function hashString(str: string): string {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h1 ^= str.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(36);
}

export function createDirectUrlTrack(
  rawUrl: string,
  customTitle?: string,
  customArtist?: string,
  forcedType: 'auto' | 'audio' | 'video' = 'auto'
): Track {
  const normalized = normalizeDirectMediaUrl(rawUrl);
  const urlObj = new URL(normalized);
  const rawSegment = decodeURIComponent(urlObj.pathname.split('/').pop() || '') || 'stream.mp3';
  const ext = getFileExtension(rawSegment);

  let mediaType: MediaType = 'audio';
  if (forcedType === 'video') mediaType = 'video';
  else if (forcedType === 'audio') mediaType = 'audio';
  else if (VIDEO_EXTS.has(ext)) mediaType = 'video';

  const parsedFallback = parseFilenameFallback(rawSegment);
  const title = customTitle?.trim() || parsedFallback.title || 'Online Stream';
  const artist =
    customArtist?.trim() ||
    (parsedFallback.artist !== 'Artis Tidak Diketahui' ? parsedFallback.artist : urlObj.hostname);

  return {
    id: `url_${hashString(normalized)}`,
    title,
    artist,
    album: 'Online Stream',
    duration: 0,
    fileName: rawSegment,
    mediaType,
    palette: getSeededPalette(`${title}-${artist}-${normalized}`),
    addedAt: Date.now(),
    sourceType: 'url',
    remoteUrl: normalized,
  };
}

export async function downloadRemoteTrackBlob(
  track: Track,
  apiKey: string
): Promise<Blob> {
  let targetUrl: string;
  let headers: Record<string, string> | undefined;

  if (track.sourceType === 'gdrive' && track.driveFileId) {
    if (!apiKey.trim()) {
      throw new Error(
        'Masukkan Google Drive API Key di menu Cloud untuk mengunduh file Google Drive secara offline.'
      );
    }
    targetUrl = buildGoogleDriveApiStreamUrl(track.driveFileId, apiKey);
    headers = buildResourceKeyHeader(track.driveFileId, track.driveResourceKey);
  } else if (track.remoteUrl) {
    targetUrl = track.remoteUrl;
  } else {
    throw new Error('Sumber URL online tidak ditemukan pada lagu ini.');
  }

  const res = await fetch(targetUrl, headers ? { headers } : undefined);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (track.sourceType === 'gdrive') {
      throw new Error(translateDriveApiError(res.status, errText));
    }
    throw new Error(`Gagal mengunduh media (HTTP ${res.status}).`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      'Server mengembalikan halaman web (HTML), bukan file audio/video langsung. Pastikan link adalah direct link atau gunakan Google Drive API Key.'
    );
  }

  return res.blob();
}
