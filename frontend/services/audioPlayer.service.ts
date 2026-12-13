export class AudioPlayerService {
  private context: AudioContext | null = null;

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

  subscribePlaybackState(listener: (playing: boolean) => void): () => void {
    this.playbackStateListeners.add(listener);
    listener(this.playbackActive);
    return () => this.playbackStateListeners.delete(listener);
  }

  async playChunk(mp3Bytes: Uint8Array, onPlaybackStart?: () => void): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext();
      this.nextPlaybackTime = this.context.currentTime;
    }

    const ctx = this.context;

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
      source.connect(ctx.destination);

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
    }
    this.nextPlaybackTime = 0;
  }
}
