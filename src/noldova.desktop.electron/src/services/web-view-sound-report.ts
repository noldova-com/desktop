/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewSoundReport {
  private readonly tell: (isPlaying: boolean, isMuted: boolean) => void;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private isPlaying: boolean = false;
  private isMuted: boolean;
  private pause: AbortController | null = null;

  public constructor(tell: (isPlaying: boolean, isMuted: boolean) => void, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, isMuted: boolean) {
    this.tell = tell;
    this.waitAsync = waitAsync;
    this.isMuted = isMuted;
  }

  public note(isPlaying: boolean, isMuted: boolean): void {
    if (isPlaying)
      this.end();
    else if (this.isPlaying && Object.isNull(this.pause))
      this.startPause();
    this.change(isPlaying || this.isPlaying, isMuted);
  }

  public end(): void {
    this.pause?.abort();
    this.pause = null;
  }

  private startPause(): void {
    const pause = new AbortController();
    this.pause = pause;
    void this.waitAsync(Resources.webViewSoundPauseTime, pause.signal).then(() => {
      this.pause = null;
      this.change(false, this.isMuted);
    }, () => undefined);
  }

  private change(isPlaying: boolean, isMuted: boolean): void {
    if (this.isPlaying === isPlaying && this.isMuted === isMuted)
      return;
    this.isPlaying = isPlaying;
    this.isMuted = isMuted;
    this.tell(isPlaying, isMuted);
  }
}
