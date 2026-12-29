import type { Track } from '../types';
import { extractPaletteFromImage } from './colorExtract';

function encodeWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const numSamples = left.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = numSamples * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface SynthTrackConfig {
  id: string;
  title: string;
  artist: string;
  album: string;
  bpm: number;
  bars: number;
  chords: number[][];
  bassNotes: number[];
  melodyPattern: (number | null)[];
  style: 'lofi' | 'synthwave' | 'aurora';
  coverColors: [string, string, string];
  coverSubtitle: string;
  lyrics: string;
}

function makeCoverDataUrl(
  title: string,
  subtitle: string,
  colors: [string, string, string]
): string {
  const [c1, c2, c3] = colors;
  // Render raster PNG via Canvas so Android & iOS Lock Screen MediaSession artwork renders cleanly
  if (typeof document !== 'undefined') {
    try {
      const size = 512;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const bg = ctx.createLinearGradient(0, 0, size, size);
        bg.addColorStop(0, c1);
        bg.addColorStop(0.55, c2);
        bg.addColorStop(1, c3);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, size, size);

        const orb1 = ctx.createRadialGradient(size * 0.3, size * 0.28, 10, size * 0.3, size * 0.28, size * 0.55);
        orb1.addColorStop(0, 'rgba(255,255,255,0.42)');
        orb1.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = orb1;
        ctx.fillRect(0, 0, size, size);

        const orb2 = ctx.createRadialGradient(size * 0.78, size * 0.76, 10, size * 0.78, size * 0.76, size * 0.5);
        orb2.addColorStop(0, 'rgba(5,6,14,0.55)');
        orb2.addColorStop(1, 'rgba(5,6,14,0)');
        ctx.fillStyle = orb2;
        ctx.fillRect(0, 0, size, size);

        // Glass vinyl disc
        ctx.beginPath();
        ctx.arc(256, 232, 134, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(7,9,18,0.3)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.stroke();

        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(256, 232, 96, 0, Math.PI * 2);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(255,255,255,0.24)';
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(256, 232, 46, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255,255,255,0.52)';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(256, 232, 14, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fill();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 32px system-ui, -apple-system, sans-serif';
        ctx.fillText(title, 256, 424);

        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '600 15px system-ui, -apple-system, sans-serif';
        ctx.fillText(subtitle.toUpperCase(), 256, 456);

        return canvas.toDataURL('image/png');
      }
    } catch {
      // fallback to SVG data URL below
    }
  }

  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="55%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="${c3}"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" fill="url(#bg)"/>
    <circle cx="256" cy="236" r="134" fill="rgba(7,9,18,0.28)" stroke="rgba(255,255,255,0.34)" stroke-width="2"/>
    <text x="256" y="424" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="30" font-weight="700">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function synthesizeMusic(cfg: SynthTrackConfig): { blob: Blob; duration: number } {
  const sampleRate = 22050;
  const secPerBeat = 60 / cfg.bpm;
  const barDur = secPerBeat * 4;
  const duration = barDur * cfg.bars;
  const totalSamples = Math.floor(duration * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const stepDur = secPerBeat / 2; // eighth note
  const totalSteps = cfg.bars * 8;

  // Deterministic pseudo-random for hi-hat/snare noise
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barDur);
    const chordIdx = barIdx % cfg.chords.length;
    const barTime = t - barIdx * barDur;
    const beatInBar = barTime / secPerBeat;
    const beatFrac = beatInBar - Math.floor(beatInBar);
    const beatTime = beatFrac * secPerBeat;

    // Warm Pad / Electric Piano Chord
    const chord = cfg.chords[chordIdx];
    const chordEnv =
      Math.min(1, barTime / 0.08) *
      Math.exp(-barTime * (cfg.style === 'lofi' ? 0.55 : cfg.style === 'aurora' ? 0.42 : 0.7));
    let chordL = 0;
    let chordR = 0;
    for (let n = 0; n < chord.length; n++) {
      const f = midiToFreq(chord[n]);
      const detune = n % 2 === 0 ? 1.002 : 0.998;
      const w1 = Math.sin(2 * Math.PI * f * t);
      const w2 = 0.25 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-barTime * 1.4);
      const val = (w1 + w2) * chordEnv;
      chordL += val * (n % 2 === 0 ? 0.65 : 0.35);
      chordR += val * (n % 2 === 0 ? 0.35 : 0.65) * Math.cos(0.01 * detune);
    }
    chordL *= 0.14;
    chordR *= 0.14;

    // Bassline
    const bassFreq = midiToFreq(cfg.bassNotes[chordIdx]);
    const bassBeat = cfg.style === 'synthwave' ? (t % (secPerBeat * 0.5)) : (t % secPerBeat);
    const bassEnv = Math.min(1, bassBeat / 0.015) * Math.exp(-bassBeat * (cfg.style === 'synthwave' ? 6.5 : 3.2));
    const bassSig =
      (Math.sin(2 * Math.PI * bassFreq * t) +
        (cfg.style === 'synthwave' ? 0.32 * Math.sin(2 * Math.PI * bassFreq * 2 * t) : 0.12 * Math.sin(2 * Math.PI * bassFreq * 2 * t))) *
      bassEnv *
      0.28;

    // Kick drum on beats 0 and 2 (plus syncopation on lofi)
    let kick = 0;
    const isKickBeat =
      Math.floor(beatInBar) === 0 ||
      Math.floor(beatInBar) === 2 ||
      (cfg.style === 'synthwave' && (Math.floor(beatInBar) === 1 || Math.floor(beatInBar) === 3));
    if (isKickBeat && beatTime < 0.22) {
      const kEnv = Math.exp(-beatTime * 18);
      const kFreq = 46 + 110 * Math.exp(-beatTime * 38);
      kick = Math.sin(2 * Math.PI * kFreq * beatTime) * kEnv * 0.36;
    }

    // Soft snare/clap on beats 1 and 3
    let snare = 0;
    const isSnareBeat = Math.floor(beatInBar) === 1 || Math.floor(beatInBar) === 3;
    if (isSnareBeat && beatTime < 0.16 && cfg.style !== 'aurora') {
      const sEnv = Math.exp(-beatTime * 24);
      snare = (rand() * 0.65 + Math.sin(2 * Math.PI * 190 * beatTime) * 0.35) * sEnv * 0.16;
    }

    // Crisp hi-hat on 8th notes
    const eighthTime = t % stepDur;
    let hat = 0;
    if (eighthTime < 0.045) {
      const hEnv = Math.exp(-eighthTime * 85);
      hat = rand() * hEnv * (cfg.style === 'aurora' ? 0.035 : 0.065);
    }

    // Lead melody / arpeggio on 8th note steps
    const stepIdx = Math.floor(t / stepDur);
    let leadL = 0;
    let leadR = 0;
    if (stepIdx < totalSteps) {
      const note = cfg.melodyPattern[stepIdx % cfg.melodyPattern.length];
      if (note !== null) {
        const noteTime = t - stepIdx * stepDur;
        const nFreq = midiToFreq(note);
        const nEnv = Math.min(1, noteTime / 0.012) * Math.exp(-noteTime * (cfg.style === 'synthwave' ? 5.2 : 4.0));
        const vibrato = 1 + 0.003 * Math.sin(2 * Math.PI * 5.2 * t);
        const leadWave =
          (Math.sin(2 * Math.PI * nFreq * vibrato * t) +
            0.22 * Math.sin(2 * Math.PI * nFreq * 2 * t) +
            (cfg.style === 'synthwave' ? 0.15 * Math.sin(2 * Math.PI * nFreq * 3 * t) : 0)) *
          nEnv *
          0.17;
        const pan = 0.5 + 0.32 * Math.sin(stepIdx * 0.7);
        leadL = leadWave * (1 - pan * 0.45);
        leadR = leadWave * (0.55 + pan * 0.45);
      }
    }

    // Gentle fade-in and fade-out at track ends
    const endFade = Math.min(1, t / 0.8) * Math.min(1, (duration - t) / 1.8);
    const lSample = (chordL + bassSig + kick + snare + hat * 0.9 + leadL) * endFade;
    const rSample = (chordR + bassSig + kick + snare + hat * 1.1 + leadR) * endFade;

    // Soft saturation limiter
    left[i] = Math.tanh(lSample * 1.15);
    right[i] = Math.tanh(rSample * 1.15);
  }

  return { blob: encodeWav(left, right, sampleRate), duration };
}

const DEMO_CONFIGS: SynthTrackConfig[] = [
  {
    id: 'demo_midnight_glass',
    title: 'Midnight Glass',
    artist: 'AuraPlay Studio',
    album: 'Neon Reflections',
    bpm: 92,
    bars: 12,
    chords: [
      [60, 64, 67, 71], // Cmaj7
      [57, 60, 64, 67], // Am7
      [62, 65, 69, 72], // Dm7
      [55, 59, 62, 67], // G6
    ],
    bassNotes: [36, 33, 38, 31],
    melodyPattern: [
      76, null, 74, 72, null, 71, 72, null,
      79, null, 76, null, 74, 72, 69, null,
      72, null, 74, 76, null, 74, 72, null,
      71, null, 74, null, 76, null, null, null,
    ],
    style: 'lofi',
    coverColors: ['#4c1d95', '#7c3aed', '#06b6d4'],
    coverSubtitle: 'Lo-Fi Chill Session',
    lyrics: `[00:00.50]Cahaya neon jatuh di kaca jendela malam
[00:04.20]Irama pelan mengalir di ruang yang tenang
[00:08.00]Bass hangat berdetak menyapa detak waktu
[00:11.80]Biarkan melodi ini menemani fokusmu
[00:15.60]Setiap frekuensi bergerak mengikuti rasa
[00:19.40]Atur Equalizer sesuai selera telinga
[00:23.20]Klik baris lirik mana saja untuk melompat
[00:27.00]Midnight Glass — nikmati musik tanpa batas`,
  },
  {
    id: 'demo_sunset_drive',
    title: 'Sunset Overdrive',
    artist: 'Klara Synth',
    album: 'Horizon 1989',
    bpm: 112,
    bars: 14,
    chords: [
      [57, 60, 64, 69], // Am
      [53, 57, 60, 65], // F
      [60, 64, 67, 72], // C
      [55, 59, 62, 67], // G
    ],
    bassNotes: [33, 29, 36, 31],
    melodyPattern: [
      69, 72, 76, 72, 81, 76, 72, 76,
      69, 72, 77, 72, 81, 77, 72, 77,
      72, 76, 79, 76, 84, 79, 76, 79,
      71, 74, 79, 74, 83, 79, 74, null,
    ],
    style: 'synthwave',
    coverColors: ['#9d174d', '#f97316', '#facc15'],
    coverSubtitle: 'Retro Synthwave',
    lyrics: `[00:00.40]Langit senja berpendar jingga di cakrawala
[00:04.30]Jalanan kota menyala di bawah lampu senja
[00:08.50]Synthesizer melaju cepat memecah sunyi
[00:12.80]Warna tema berubah mengikuti sampul album ini
[00:17.10]Coba mode Visualizer Radial atau Gelombang
[00:21.40]Rasakan Bass Boost menyala di setiap hentakan
[00:25.70]Sunset Overdrive — terus melaju hingga pagi`,
  },
  {
    id: 'demo_aurora_drift',
    title: 'Aurora Drift',
    artist: 'Nusa Ambient',
    album: 'Northern Calm',
    bpm: 80,
    bars: 10,
    chords: [
      [52, 59, 64, 67], // Em9
      [48, 55, 60, 64], // Cmaj7
      [55, 62, 67, 71], // Gmaj7
      [50, 57, 62, 66], // D
    ],
    bassNotes: [40, 36, 43, 38],
    melodyPattern: [
      76, null, null, 74, 71, null, 67, null,
      72, null, 76, null, 79, null, 76, null,
      74, null, null, 71, 74, null, 78, null,
      76, null, 74, null, 71, null, null, null,
    ],
    style: 'aurora',
    coverColors: ['#064e3b', '#10b981', '#0ea5e9'],
    coverSubtitle: 'Ambient Focus',
    lyrics: `[00:00.60]Angin dingin menyapu langit hijau utara
[00:05.00]Nada-nada lembut berayun perlahan di udara
[00:09.80]Nyalakan Sleep Timer saat bersiap istirahat
[00:14.60]Musik akan mengecil halus sebelum berhenti
[00:19.60]Seret file MP3 atau folder musikmu ke sini
[00:24.80]Aurora Drift — ruang tenang untuk harimu`,
  },
];

export async function generateDemoTracks(): Promise<Array<{ track: Track; blob: Blob }>> {
  const results: Array<{ track: Track; blob: Blob }> = [];
  const now = Date.now();
  for (let idx = 0; idx < DEMO_CONFIGS.length; idx++) {
    const cfg = DEMO_CONFIGS[idx];
    const { blob, duration } = synthesizeMusic(cfg);
    const coverArt = makeCoverDataUrl(cfg.title, cfg.coverSubtitle, cfg.coverColors);
    const palette = await extractPaletteFromImage(coverArt, cfg.id);
    const track: Track = {
      id: cfg.id,
      title: cfg.title,
      artist: cfg.artist,
      album: cfg.album,
      duration,
      fileName: `${cfg.artist} - ${cfg.title}.wav`,
      mediaType: 'audio',
      coverArt,
      palette,
      lyrics: cfg.lyrics,
      addedAt: now - idx * 1000,
      isDemo: true,
      fileSize: blob.size,
      mimeType: 'audio/wav',
    };
    results.push({ track, blob });
  }
  return results;
}
