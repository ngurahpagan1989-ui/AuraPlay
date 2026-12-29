import { parseBlob } from 'music-metadata';
import type { MediaType, Track } from '../types';
import { extractPaletteFromImage, getSeededPalette } from './colorExtract';
import { formatLrcTimestamp } from './lrcParser';

const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'm4v', 'webm', 'mov', 'ogv', 'mkv']);

export function getFileExtension(name: string): string {
  return name.split('.').pop()?.toLowerCase() || '';
}

export function isVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('audio/')) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  return VIDEO_EXTENSIONS.has(getFileExtension(file.name));
}

export function isAudioFile(file: File): boolean {
  if (isVideoFile(file)) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  return AUDIO_EXTENSIONS.has(getFileExtension(file.name));
}

export function isMediaFile(file: File): boolean {
  return isAudioFile(file) || isVideoFile(file);
}

export function isLrcFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.lrc');
}

export function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, '');
}

export function parseFilenameFallback(fileName: string): { title: string; artist: string } {
  const base = stripExtension(fileName).replace(/_/g, ' ').trim();
  const stripped = base.replace(/^\d{1,3}(?:[._-]\s*|\s+[-–—]\s+)/, '').trim();
  const cleaned = stripped || base;
  const parts = cleaned.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Artis Tidak Diketahui',
      title: parts.slice(1).join(' - ').trim() || cleaned,
    };
  }
  return {
    artist: 'Artis Tidak Diketahui',
    title: cleaned || base || 'Media Tanpa Judul',
  };
}

function probeAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';

    let finished = false;
    const done = (val: number) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeoutId);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };

    const timeoutId = window.setTimeout(() => done(audio.duration), 6000);
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(0);
    audio.src = url;
  });
}

interface VideoProbeResult {
  duration: number;
  width: number;
  height: number;
  thumbnail?: string;
}

function probeVideoAndThumbnail(blob: Blob, needThumbnail: boolean): Promise<VideoProbeResult> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let finished = false;
    const finish = (result: VideoProbeResult) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeoutId);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };

    const timeoutId = window.setTimeout(() => {
      finish({
        duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
      });
    }, 6000);

    const captureFrame = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const vw = video.videoWidth || 0;
      const vh = video.videoHeight || 0;
      let thumbnail: string | undefined;

      if (needThumbnail && vw > 0 && vh > 0) {
        try {
          const maxW = 640;
          const scale = Math.min(1, maxW / vw);
          const cw = Math.max(1, Math.round(vw * scale));
          const ch = Math.max(1, Math.round(vh * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, cw, ch);
            thumbnail = canvas.toDataURL('image/jpeg', 0.85);
          }
        } catch {
          // ignore canvas capture errors
        }
      }

      finish({ duration: dur, width: vw, height: vh, thumbnail });
    };

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (!needThumbnail) {
        finish({ duration: dur, width: video.videoWidth || 0, height: video.videoHeight || 0 });
        return;
      }
      const targetTime = dur > 3 ? Math.min(4, dur * 0.15) : Math.min(0.5, dur * 0.25);
      if (targetTime > 0.05) {
        video.currentTime = targetTime;
      } else if (video.readyState >= 2) {
        captureFrame();
      }
    };

    video.onloadeddata = () => {
      if (!needThumbnail) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const targetTime = dur > 3 ? Math.min(4, dur * 0.15) : Math.min(0.5, dur * 0.25);
      if (targetTime <= 0.05) {
        captureFrame();
      }
    };

    video.onseeked = () => captureFrame();
    video.onerror = () => finish({ duration: 0, width: 0, height: 0 });
    video.src = url;
  });
}

function resizeCoverToDataUrl(blob: Blob, maxSize = 480): Promise<string | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
          return;
        }
      } catch {
        // fallback below
      }
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    img.src = url;
  });
}

export async function extractTrackMetadata(
  file: File,
  pairedLyrics?: string,
  addedAt?: number
): Promise<Track> {
  const videoFlag = isVideoFile(file);
  const mediaType: MediaType = videoFlag ? 'video' : 'audio';
  const fallback = parseFilenameFallback(file.name);
  let title = fallback.title;
  let artist = fallback.artist;
  let album = videoFlag ? 'Video Musik' : 'Single';
  let duration = 0;
  let coverArt: string | undefined;
  let lyrics = pairedLyrics;
  let videoWidth: number | undefined;
  let videoHeight: number | undefined;

  try {
    const metadata = await parseBlob(file);
    if (metadata.common.title?.trim()) title = metadata.common.title.trim();
    if (metadata.common.artist?.trim()) artist = metadata.common.artist.trim();
    else if (metadata.common.albumartist?.trim()) artist = metadata.common.albumartist.trim();
    if (metadata.common.album?.trim()) album = metadata.common.album.trim();
    if (metadata.format.duration && Number.isFinite(metadata.format.duration)) {
      duration = metadata.format.duration;
    }

    const picture = metadata.common.picture?.[0];
    if (picture && picture.data && picture.data.length > 0) {
      const picBlob = new Blob([new Uint8Array(picture.data)], {
        type: picture.format || 'image/jpeg',
      });
      coverArt = await resizeCoverToDataUrl(picBlob);
    }

    if (!lyrics && metadata.common.lyrics && metadata.common.lyrics.length > 0) {
      const lyrEntry = metadata.common.lyrics[0];
      if (typeof lyrEntry === 'string') {
        lyrics = lyrEntry;
      } else if (lyrEntry && typeof lyrEntry === 'object') {
        if (Array.isArray(lyrEntry.syncText) && lyrEntry.syncText.length > 0) {
          lyrics = lyrEntry.syncText
            .map((s) => `${formatLrcTimestamp((s.timestamp || 0) / 1000)}${s.text}`)
            .join('\n');
        } else if (lyrEntry.text) {
          lyrics = lyrEntry.text;
        }
      }
    }
  } catch {
    // Metadata parse failed, rely on filename & media element probe
  }

  if (videoFlag) {
    const probe = await probeVideoAndThumbnail(file, !coverArt);
    if (!duration && probe.duration > 0) duration = probe.duration;
    if (probe.width > 0) videoWidth = probe.width;
    if (probe.height > 0) videoHeight = probe.height;
    if (!coverArt && probe.thumbnail) coverArt = probe.thumbnail;
  } else if (!duration) {
    duration = await probeAudioDuration(file);
  }

  const palette = coverArt
    ? await extractPaletteFromImage(coverArt, `${title}-${artist}`)
    : getSeededPalette(`${title}-${artist}`);

  return {
    id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    title,
    artist,
    album,
    duration,
    fileName: file.name,
    mediaType,
    videoWidth,
    videoHeight,
    coverArt,
    palette,
    lyrics,
    addedAt: addedAt ?? Date.now(),
    fileSize: file.size,
    mimeType: file.type || (videoFlag ? 'video/mp4' : 'audio/mpeg'),
  };
}
