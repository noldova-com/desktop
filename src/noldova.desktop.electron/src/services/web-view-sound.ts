/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { WebViewMute } from "./web-view-mute.js";
import { WebViewSite } from "./web-view-site.js";
import type { WebViewSoundLearning } from "./web-view-sound-learning.js";
import type { WebViewSoundReport } from "./web-view-sound-report.js";
import type { WebViewSoundRule } from "./web-view-sound-rule.js";
import type { WebViewUsedHosts } from "./web-view-used-hosts.js";

export class WebViewSound {
  private readonly used: WebViewUsedHosts;
  private readonly rule: WebViewSoundRule | null;
  private readonly learning: WebViewSoundLearning | null;
  private readonly mute: WebViewMute;
  private readonly report: WebViewSoundReport | null;
  private readonly unfollow: () => void;
  private contents: IWebViewContents | null = null;
  private isNextFree: boolean = false;
  private isFree: boolean = false;
  private shown: string = String.empty;
  private coming: string | null = null;
  private isPressed: boolean = false;
  private isSilent: boolean = true;

  public constructor(used: WebViewUsedHosts, mute: WebViewMute, rule: WebViewSoundRule | null = null, learning: WebViewSoundLearning | null = null, report: WebViewSoundReport | null = null) {
    this.used = used;
    this.mute = mute;
    this.rule = rule;
    this.learning = learning;
    this.report = report;
    this.unfollow = mute.follow(() => this.apply());
  }

  public end(): void {
    this.unfollow();
    this.report?.end();
  }

  public decideStart(address: string | null): boolean {
    this.isNextFree = !Object.isNull(address) && this.startsByItself(address);
    return this.isNextFree;
  }

  public needsNewStart(address: string): boolean {
    return !this.isFree && this.startsByItself(address);
  }

  public startsByItself(address: string): boolean {
    return this.rule?.startsByItself(address) === true;
  }

  public noteStart(address: string): void {
    this.coming = address;
    this.apply();
  }

  public noteRest(): void {
    if (Object.isNull(this.coming) || this.contents?.isLoadingMainFrame() !== false)
      return;
    this.coming = null;
    this.apply();
  }

  public noteOpened(contents: IWebViewContents): void {
    this.contents = contents;
    this.isPressed = true;
    this.apply();
  }

  public noteDocument(contents: IWebViewContents, address: string): void {
    if (this.contents?.id !== contents.id) {
      this.contents = contents;
      this.isFree = this.isNextFree;
      this.isNextFree = false;
      this.coming = null;
    }
    this.shown = address;
    this.isPressed = false;
    if (this.coming === address)
      this.coming = null;
    this.apply();
  }

  public noteUse(address: string): void {
    this.used.add(WebViewSite.hostOf(address));
    this.isPressed = true;
    this.apply();
  }

  public noteGone(): void {
    this.report?.note(false, this.mute.isMuted);
  }

  public apply(): void {
    if (this.contents?.isDestroyed() !== false)
      return this.noteGone();
    this.isSilent = !(this.isPressed || this.isHeard(this.shown)) || this.isFree && !Object.isNull(this.coming) && (this.isSilent || !this.isHeard(this.coming));
    this.contents.setAudioMuted(this.isSilent || this.mute.isMuted);
    const isPlaying = !this.isSilent && this.contents.isCurrentlyAudible();
    this.learning?.noteHeard(isPlaying && !this.mute.isMuted);
    this.report?.note(isPlaying, this.mute.isMuted);
  }

  private isHeard(address: string): boolean {
    return this.used.has(WebViewSite.hostOf(address)) || this.isFree && this.startsByItself(address);
  }
}
