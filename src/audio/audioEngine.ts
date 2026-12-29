import type { EqState } from '../types';

export const EQ_BANDS = [
  { freq: 32, label: '32' },
  { freq: 64, label: '64' },
  { freq: 125, label: '125' },
  { freq: 250, label: '250' },
  { freq: 500, label: '500' },
  { freq: 1000, label: '1K' },
  { freq: 2000, label: '2K' },
  { freq: 4000, label: '4K' },
  { freq: 8000, label: '8K' },
  { freq: 16000, label: '16K' },
] as const;

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [6.5, 5.5, 4, 2, 0, 0, 0, 1, 1.5, 2],
  Pop: [-1, 1.5, 3.5, 4, 2, 0, -1, 1.5, 3, 3.5],
  Rock: [4.5, 3.5, 1.5, -1, -2, 0.5, 2.5, 4, 4.5, 4],
  Jazz: [2.5, 2, 1, 2, -1, -1, 0, 1.5, 2.5, 3],
  Vocal: [-2.5, -2, -1, 1.5, 4, 5, 4, 2, 0.5, -1],
  Electronic: [5, 4, 1.5, 0, -1.5, 1, 2, 3.5, 5, 5.5],
  Acoustic: [2, 1.5, 1, 0.5, 2, 1.5, 2.5, 3, 2, 1],
  'Late Night': [3, 2.5, 1, 0, 1, 1.5, 0, -1.5, -2.5, -3],
};

export interface AudioEventHandlers {
  onTimeUpdate: (time: number) => void;
  onLoadedMetadata: (duration: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onEnded: () => void;
}

function createConfiguredMedia(): HTMLVideoElement {
  const el = document.createElement('video');
  el.crossOrigin = 'anonymous';
  el.preload = 'auto';
  el.playsInline = true;
  el.setAttribute('playsinline', '');
  el.setAttribute('webkit-playsinline', '');
  el.setAttribute('x-webkit-airplay', 'allow');
  el.controls = false;
  el.style.width = '100%';
  el.style.height = '100%';
  el.style.objectFit = 'contain';
  el.style.display = 'block';
  el.style.background = '#05060c';
  if ('preservesPitch' in el) {
    el.preservesPitch = true;
  }
  return el;
}

class MediaEngine {
  /** DSP media element routed through Web Audio API (10-band EQ + Analyser) — plays BOTH MP3 & MP4 */
  private readonly dspMedia: HTMLVideoElement;
  /** Direct native OS media element (never hijacked by AudioContext — rock-solid on lock screen) */
  private readonly directMedia: HTMLVideoElement;

  /** Offscreen host keeps unmounted video elements alive for uninterrupted background audio */
  private parkingHost: HTMLDivElement | null = null;
  /** Stack of mounted VideoSurface DOM containers (e.g. Hero -> Fullscreen) for seamless reparenting */
  private hostStack: HTMLElement[] = [];

  private backgroundSafeMode = false;
  private isSwitchingMode = false;

  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private analyser: AnalyserNode | null = null;
  private fadeGain: GainNode | null = null;
  private masterGain: GainNode | null = null;

  private currentUrl: string | null = null;
  private volume = 0.82;
  private muted = false;
  private playbackRate = 1;
  private fadeMultiplier = 1;
  private handlers: AudioEventHandlers | null = null;

  private eqState: EqState = {
    enabled: true,
    preset: 'Flat',
    preamp: 0,
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };

  constructor() {
    this.dspMedia = createConfiguredMedia();
    this.directMedia = createConfiguredMedia();

    const wire = (el: HTMLVideoElement, isDirect: boolean) => {
      el.addEventListener('timeupdate', () => {
        if (this.backgroundSafeMode !== isDirect || this.isSwitchingMode) return;
        this.handlers?.onTimeUpdate(el.currentTime || 0);
      });
      el.addEventListener('loadedmetadata', () => {
        if (this.backgroundSafeMode !== isDirect || this.isSwitchingMode) return;
        if (Number.isFinite(el.duration) && el.duration > 0) {
          this.handlers?.onLoadedMetadata(el.duration);
          this.syncMediaPosition();
        }
      });
      el.addEventListener('play', () => {
        if (this.backgroundSafeMode !== isDirect || this.isSwitchingMode) return;
        this.updateMediaPlaybackState('playing');
        this.syncMediaPosition();
        this.handlers?.onPlay();
      });
      el.addEventListener('pause', () => {
        if (this.backgroundSafeMode !== isDirect || this.isSwitchingMode) return;
        this.updateMediaPlaybackState('paused');
        this.handlers?.onPause();
      });
      el.addEventListener('ended', () => {
        if (this.backgroundSafeMode !== isDirect || this.isSwitchingMode) return;
        this.handlers?.onEnded();
      });
    };

    wire(this.dspMedia, false);
    wire(this.directMedia, true);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.backgroundSafeMode && this.ctx && !this.dspMedia.paused) {
          if (this.ctx.state !== 'running') {
            void this.ctx.resume().catch(() => {});
          }
        }
        if (!this.audio.paused) {
          this.syncMediaPosition();
        }
      });
    }
  }

  private ensureParkingHost(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.parkingHost) {
      const div = document.createElement('div');
      div.setAttribute('aria-hidden', 'true');
      div.style.cssText =
        'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-9999px;top:-9999px;overflow:hidden;';
      document.body.appendChild(div);
      this.parkingHost = div;
    }
    return this.parkingHost;
  }

  private syncDomMount(): void {
    const parking = this.ensureParkingHost();
    const active = this.audio;
    const inactive = this.backgroundSafeMode ? this.dspMedia : this.directMedia;

    if (parking && inactive.parentElement !== parking) {
      parking.appendChild(inactive);
    }

    const topHost = this.hostStack[this.hostStack.length - 1];
    if (topHost && document.contains(topHost)) {
      if (active.parentElement !== topHost) {
        topHost.appendChild(active);
      }
    } else if (parking && active.parentElement !== parking) {
      parking.appendChild(active);
    }
  }

  /** Mount the persistent active <video> element into a visible VideoSurface container */
  public attachVideoHost(host: HTMLElement): void {
    this.hostStack = this.hostStack.filter((h) => h !== host);
    this.hostStack.push(host);
    this.syncDomMount();
  }

  /** Detach a VideoSurface container and automatically fall back to the previous host or parking */
  public detachVideoHost(host: HTMLElement): void {
    this.hostStack = this.hostStack.filter((h) => h !== host);
    this.syncDomMount();
  }

  public async togglePictureInPicture(): Promise<boolean> {
    const el = this.audio;
    if (!('pictureInPictureEnabled' in document)) return false;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return false;
      }
      if (el.readyState >= 1 && el.videoWidth > 0) {
        await el.requestPictureInPicture();
        return true;
      }
    } catch {
      // ignore unsupported PiP errors
    }
    return false;
  }

  public async requestVideoFullscreen(): Promise<void> {
    const el = this.audio;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (
        'webkitEnterFullscreen' in el &&
        typeof (el as unknown as { webkitEnterFullscreen: () => void }).webkitEnterFullscreen ===
          'function'
      ) {
        (el as unknown as { webkitEnterFullscreen: () => void }).webkitEnterFullscreen();
      }
    } catch {
      // ignore fullscreen errors
    }
  }

  public get audio(): HTMLVideoElement {
    return this.backgroundSafeMode ? this.directMedia : this.dspMedia;
  }

  public isBackgroundSafeMode(): boolean {
    return this.backgroundSafeMode;
  }

  public hasLoadedSource(): boolean {
    return Boolean(this.currentUrl);
  }

  public subscribe(handlers: AudioEventHandlers): () => void {
    this.handlers = handlers;
    return () => {
      if (this.handlers === handlers) {
        this.handlers = null;
      }
    };
  }

  private updateMediaPlaybackState(state: MediaSessionPlaybackState): void {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = state;
      } catch {
        // ignore
      }
    }
  }

  public syncMediaPosition(): void {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    const el = this.audio;
    if (!Number.isFinite(el.duration) || el.duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: el.duration,
        playbackRate: el.playbackRate || 1,
        position: Math.max(0, Math.min(el.duration, el.currentTime || 0)),
      });
    } catch {
      // ignore invalid position state edge cases
    }
  }

  public ensureGraph(): void {
    if (this.backgroundSafeMode) return;

    if (this.ctx) {
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(this.dspMedia);
    const preamp = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.82;

    const fadeGain = ctx.createGain();
    fadeGain.gain.value = this.fadeMultiplier;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : this.volume;

    const filters = EQ_BANDS.map((band, index) => {
      const f = ctx.createBiquadFilter();
      if (index === 0) f.type = 'lowshelf';
      else if (index === EQ_BANDS.length - 1) f.type = 'highshelf';
      else {
        f.type = 'peaking';
        f.Q.value = 1.4;
      }
      f.frequency.value = band.freq;
      f.gain.value = 0;
      return f;
    });

    source.connect(preamp);
    let prev: AudioNode = preamp;
    for (const f of filters) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(analyser);
    analyser.connect(fadeGain);
    fadeGain.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.dspMedia.volume = 1;
    this.dspMedia.muted = false;

    ctx.onstatechange = () => {
      if (!this.backgroundSafeMode && !this.dspMedia.paused && ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }
    };

    this.ctx = ctx;
    this.source = source;
    this.preampNode = preamp;
    this.filters = filters;
    this.analyser = analyser;
    this.fadeGain = fadeGain;
    this.masterGain = masterGain;

    this.applyEq(this.eqState);
  }

  public async setBackgroundSafeMode(enabled: boolean): Promise<void> {
    if (this.backgroundSafeMode === enabled) return;

    const prevEl = this.audio;
    const wasPlaying = !prevEl.paused && Boolean(this.currentUrl);
    const resumeTime = prevEl.currentTime || 0;

    this.isSwitchingMode = true;
    try {
      prevEl.pause();
      this.backgroundSafeMode = enabled;
      const nextEl = this.audio;

      this.syncDomMount();
      this.applyDirectVolume();
      nextEl.playbackRate = this.playbackRate;

      if (this.currentUrl) {
        nextEl.src = this.currentUrl;
        nextEl.load();
        await new Promise<void>((resolve) => {
          const onReady = () => {
            nextEl.removeEventListener('loadedmetadata', onReady);
            nextEl.removeEventListener('error', onReady);
            resolve();
          };
          nextEl.addEventListener('loadedmetadata', onReady);
          nextEl.addEventListener('error', onReady);
        });
        if (resumeTime > 0 && Number.isFinite(nextEl.duration)) {
          nextEl.currentTime = Math.min(resumeTime, Math.max(0, nextEl.duration - 0.1));
        }
        if (wasPlaying) {
          if (!enabled) this.ensureGraph();
          await nextEl.play().catch(() => {});
        }
      }
    } finally {
      this.isSwitchingMode = false;
      this.syncMediaPosition();
    }
  }

  private applyDirectVolume(): void {
    const effective = this.muted ? 0 : Math.max(0, Math.min(1, this.volume * this.fadeMultiplier));
    this.directMedia.volume = effective;
    this.directMedia.muted = this.muted;
  }

  public loadBlob(blob: Blob, poster?: string): void {
    this.dspMedia.pause();
    this.directMedia.pause();

    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
    }
    this.currentUrl = URL.createObjectURL(blob);

    const active = this.audio;
    active.poster = poster || '';
    active.src = this.currentUrl;
    active.playbackRate = this.playbackRate;
    active.load();
    this.syncDomMount();
    this.resetFade();
  }

  public async play(): Promise<void> {
    if (!this.backgroundSafeMode) {
      this.ensureGraph();
      if (this.ctx && this.ctx.state !== 'running') {
        await this.ctx.resume().catch(() => {});
      }
    } else {
      this.applyDirectVolume();
    }
    this.syncDomMount();
    await this.audio.play();
    this.updateMediaPlaybackState('playing');
    this.syncMediaPosition();
  }

  public pause(): void {
    this.audio.pause();
    this.updateMediaPlaybackState('paused');
  }

  public seek(seconds: number): void {
    if (!Number.isFinite(seconds)) return;
    const el = this.audio;
    const dur = el.duration;
    const clamped = Number.isFinite(dur) ? Math.max(0, Math.min(dur, seconds)) : Math.max(0, seconds);
    el.currentTime = clamped;
    this.syncMediaPosition();
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    } else {
      this.dspMedia.volume = this.muted ? 0 : this.volume;
    }
    this.applyDirectVolume();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    } else {
      this.dspMedia.muted = muted;
    }
    this.applyDirectVolume();
  }

  public setPlaybackRate(rate: number): void {
    const safe = Math.max(0.5, Math.min(2, rate));
    this.playbackRate = safe;
    this.dspMedia.playbackRate = safe;
    this.directMedia.playbackRate = safe;
    this.syncMediaPosition();
  }

  public applyEq(eq: EqState): void {
    this.eqState = { ...eq, gains: [...eq.gains] };
    if (!this.ctx || !this.preampNode || this.filters.length === 0) return;

    const now = this.ctx.currentTime;
    const preampLinear = eq.enabled ? Math.pow(10, eq.preamp / 20) : 1;
    this.preampNode.gain.setTargetAtTime(preampLinear, now, 0.03);

    this.filters.forEach((filter, idx) => {
      const targetGain = eq.enabled ? (eq.gains[idx] ?? 0) : 0;
      filter.gain.setTargetAtTime(targetGain, now, 0.03);
    });
  }

  public setFadeMultiplier(multiplier: number, rampSeconds = 0.25): void {
    this.fadeMultiplier = Math.max(0, Math.min(1, multiplier));
    if (this.fadeGain && this.ctx) {
      this.fadeGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.fadeGain.gain.setTargetAtTime(
        this.fadeMultiplier,
        this.ctx.currentTime,
        Math.max(0.02, rampSeconds / 3)
      );
    }
    this.applyDirectVolume();
  }

  public resetFade(): void {
    this.fadeMultiplier = 1;
    if (this.fadeGain && this.ctx) {
      this.fadeGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.fadeGain.gain.setValueAtTime(1, this.ctx.currentTime);
    }
    this.applyDirectVolume();
  }

  public getAnalyser(): AnalyserNode | null {
    return this.backgroundSafeMode ? null : this.analyser;
  }
}

export const audioEngine = new MediaEngine();
