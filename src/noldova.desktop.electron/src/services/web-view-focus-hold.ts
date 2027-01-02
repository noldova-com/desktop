/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";

export class WebViewFocusHold {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private hold: symbol | null = null;
  private ending: Promise<void> | null = null;
  private isLoading: boolean = false;
  private isLeaving: boolean = false;
  private isOnlyLoad: boolean = false;
  private isWanted: boolean = false;
  private loader: string | null = null;
  private askedUrl: string | null = null;
  private request: number | null = null;
  private waits: number = 0;

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public get isOpen(): boolean {
    return Object.isNull(this.hold) && !this.isLoading;
  }

  public get isHeld(): boolean {
    return !Object.isNull(this.hold);
  }

  public get pendingRelease(): Promise<void> | null {
    return this.ending;
  }

  public async holdAsync(guest: IWebViewContents): Promise<void> {
    const hold = Symbol(Resources.focusEmulationMethod);
    this.hold = hold;
    const isHeld = await WebViewFocusHold.sendAsync(guest, true);
    if (!isHeld && this.hold === hold)
      this.hold = null;
  }

  public want(): void {
    this.isWanted = this.isLoading;
  }

  public release(guest: IWebViewContents): void {
    this.isWanted = false;
    this.end(guest);
  }

  public async endForLoadAsync(guest: IWebViewContents, url: string): Promise<void> {
    this.isOnlyLoad = !this.isLoading;
    this.isLoading = true;
    this.askedUrl = url;
    this.request = null;
    this.isWanted = false;
    this.loader = null;
    this.end(guest);
    this.waits += 1;
    await this.ending;
    this.waits -= 1;
  }

  public noteStart(guest: IWebViewContents, url: string): void {
    if (url === this.askedUrl)
      this.askedUrl = null;
    else
      this.isOnlyLoad = !this.isLoading;
    this.request = null;
    this.isLoading = true;
    this.isLeaving = true;
    this.end(guest);
  }

  public noteRequest(request: number): void {
    this.request = request;
  }

  public noteRefused(guest: IWebViewContents, request: number | null): void {
    if (!this.isOnlyLoad || this.request !== request)
      return;
    this.isLeaving = false;
    this.endLoad(guest);
  }

  public noteLoader(loader: string): void {
    this.loader = loader;
  }

  public noteShown(guest: IWebViewContents, loader: JsonValue | undefined): void {
    if (!Object.isNull(this.loader) && this.loader !== loader)
      return;
    this.isLeaving = false;
    this.endLoad(guest);
  }

  public noteMove(guest: IWebViewContents): void {
    if (!this.isLeaving)
      this.endLoad(guest);
  }

  public noteStop(guest: IWebViewContents): void {
    if (!guest.isDestroyed() && guest.isLoading())
      return;
    this.isLeaving = false;
    this.endLoad(guest);
  }

  public reset(): void {
    this.hold = null;
    this.ending = null;
    this.isLoading = false;
    this.isLeaving = false;
    this.isWanted = false;
    this.loader = null;
    this.askedUrl = null;
    this.request = null;
  }

  private endLoad(guest: IWebViewContents): void {
    if (this.waits > 0)
      return;
    const isWanted = this.isWanted;
    this.isLoading = false;
    this.isWanted = false;
    this.askedUrl = null;
    if (isWanted)
      void this.holdAsync(guest);
  }

  private end(guest: IWebViewContents): void {
    if (Object.isNull(this.hold))
      return;
    this.hold = null;
    const limit = new AbortController();
    const ending = Promise.race([WebViewFocusHold.sendAsync(guest, false), this.waitAsync(Resources.webViewFocusEndTimeout, limit.signal).catch(() => undefined)]).then(() => {
      limit.abort();
      if (this.ending === ending)
        this.ending = null;
    });
    this.ending = ending;
  }

  private static async sendAsync(guest: IWebViewContents, isEnabled: boolean): Promise<boolean> {
    try {
      await guest.debugger.sendCommand(Resources.focusEmulationMethod, { [Resources.enabledParameter]: isEnabled });
      return true;
    }
    catch {
      return false;
    }
  }
}
