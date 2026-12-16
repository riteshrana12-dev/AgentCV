export class AudioPlayerService {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserSamples: Uint8Array<ArrayBuffer> | null = null;

  private nextPlaybackTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private pendingChunks = 0;
  private playbackGeneration = 0;
  private playbackWaiters = new Set<() => void>();
  private playbackStateListeners = new Set<(playing: boolean) => void>();
  private playbackActive = false;
  private decodeQueue: Promise<void> = Promise.resolve();

  isPlaying(): boolean {
    return this.pendingChunks > 0 || this.activeSources.size > 0;
  }

  getOutputAmplitude(): number {
    if (!this.analyser || !this.analyserSamples || !this.isPlaying()) return 0;
    this.analyser.getByteTimeDomainData(this.analyserSamples);
    let sum = 0;
    for (const sample of this.analyserSamples) {
      const centered = (sample - 128) / 128;
      sum += centered * centered;
    }
    return Math.min(1, Math.sqrt(sum / this.analyserSamples.length) * 3.4);
  }

  async preparePlayback(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyserSamples = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      this.analyser.connect(this.context.destination);
      this.nextPlaybackTime = this.context.currentTime;
    }
    if (this.context.state === "suspended") await this.context.resume();
  }

  subscribePlaybackState(listener: (playing: boolean) => void): () => void {
    this.playbackStateListeners.add(listener);
    listener(this.playbackActive);
    return () => this.playbackStateListeners.delete(listener);
  }

  async playChunk(mp3Bytes: Uint8Array, onPlaybackStart?: () => void): Promise<void> {
    await this.preparePlayback();
    const ctx = this.context!;

    const arrayBuffer = mp3Bytes.buffer.slice(
      mp3Bytes.byteOffset,
      mp3Bytes.byteOffset + mp3Bytes.byteLength,
    ) as ArrayBuffer;

    const generation = this.playbackGeneration;
    this.pendingChunks++;
    const scheduleChunk = async () => {
      let audioBuffer: AudioBuffer;
      try {
        audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      } catch (error) {
        this.pendingChunks--;
        this.resolvePlaybackWaitersIfIdle();
        throw error;
      }
      if (generation !== this.playbackGeneration) {
        this.pendingChunks--;
        this.resolvePlaybackWaitersIfIdle();
        return;
      }

      const source = ctx.createBufferSource();
      this.activeSources.add(source);
      this.pendingChunks--;
      source.onended = () => {
        this.activeSources.delete(source);
        this.updatePlaybackState(this.activeSources.size > 0);
        this.resolvePlaybackWaitersIfIdle();
      };

      source.buffer = audioBuffer;
      source.connect(this.analyser ?? ctx.destination);

      const startAt = Math.max(this.nextPlaybackTime, ctx.currentTime);
      source.start(startAt);
      if (onPlaybackStart) {
        const delayMs = Math.max(0, (startAt - ctx.currentTime) * 1000);
        window.setTimeout(() => {
          if (generation === this.playbackGeneration && this.activeSources.has(source)) {
            onPlaybackStart();
          }
        }, delayMs);
      }
      this.updatePlaybackState(true);
      this.nextPlaybackTime = startAt + audioBuffer.duration;
    };

    const scheduled = this.decodeQueue.then(scheduleChunk);
    this.decodeQueue = scheduled.catch(() => undefined);
    await scheduled;
  }

  stopPlayback() {
    this.playbackGeneration++;
    for (const source of this.activeSources) {
      try {
        source.stop();
      } catch {
        // The source may finish between iteration and stop.
      }
    }
    this.activeSources.clear();
    this.updatePlaybackState(false);
    this.nextPlaybackTime = this.context?.currentTime ?? 0;
    this.resolvePlaybackWaitersIfIdle();
  }

  waitForPlaybackEnd(): Promise<void> {
    if (!this.isPlaying()) return Promise.resolve();
    return new Promise((resolve) => this.playbackWaiters.add(resolve));
  }

  private resolvePlaybackWaitersIfIdle() {
    if (this.isPlaying()) return;
    for (const resolve of this.playbackWaiters) resolve();
    this.playbackWaiters.clear();
  }

  private updatePlaybackState(playing: boolean) {
    if (this.playbackActive === playing) return;
    this.playbackActive = playing;
    for (const listener of this.playbackStateListeners) listener(playing);
  }

  async destroy() {
    this.stopPlayback();
    if (this.context) {
      await this.context.close();
      this.context = null;
      this.analyser = null;
      this.analyserSamples = null;
    }
    this.nextPlaybackTime = 0;
  }
}
