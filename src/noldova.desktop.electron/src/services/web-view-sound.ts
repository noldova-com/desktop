/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewSite } from "./web-view-site.js";
import type { WebViewSoundLearning } from "./web-view-sound-learning.js";
import type { WebViewSoundRule } from "./web-view-sound-rule.js";
import type { WebViewUsedHosts } from "./web-view-used-hosts.js";

export class WebViewSound {
  private readonly used: WebViewUsedHosts;
  private readonly rule: WebViewSoundRule | null;
  private readonly learning: WebViewSoundLearning | null;
  private contents: IWebViewContents | null = null;
  private isNextFree: boolean = false;
  private isFree: boolean = false;
  private shown: string = String.empty;
  private coming: string | null = null;
  private isPressed: boolean = false;
  private isSilent: boolean = true;

  public constructor(used: WebViewUsedHosts, rule: WebViewSoundRule | null = null, learning: WebViewSoundLearning | null = null) {
    this.used = used;
    this.rule = rule;
    this.learning = learning;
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

  public apply(): void {
    if (this.contents?.isDestroyed() !== false)
      return;
    this.isSilent = !(this.isPressed || this.isHeard(this.shown)) || this.isFree && !Object.isNull(this.coming) && (this.isSilent || !this.isHeard(this.coming));
    this.contents.setAudioMuted(this.isSilent);
    this.learning?.noteHeard(!this.isSilent && this.contents.isCurrentlyAudible());
  }

  private isHeard(address: string): boolean {
    return this.used.has(WebViewSite.hostOf(address)) || this.isFree && this.startsByItself(address);
  }
}
