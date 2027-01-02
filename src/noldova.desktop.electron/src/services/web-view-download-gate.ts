/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewDownloadPermit, WebViewDownloadRules, WebViewDownloads } from "@noldova/desktop.protocol";

import { WebViewDownloadVerdict } from "../enums/web-view-download-verdict.js";
import { Resources } from "../resources.js";
import { WebViewAskedLoad } from "./web-view-asked-load.js";

export class WebViewDownloadGate {
  private readonly now: () => number;
  private rules: WebViewDownloadRules = new WebViewDownloadRules();
  private permit: WebViewDownloadPermit = WebViewDownloadPermit.Allow;
  private dropWaiting: () => void = () => undefined;
  private load: WebViewAskedLoad | null = null;
  private requests: readonly number[] = [];
  private unpressed: number = 0;
  private pressed: number = 0;
  private press: number | undefined;
  private readonly pictures: Map<string, { readonly address: string; readonly until: number }> = new Map();

  public constructor(now: () => number) {
    this.now = now;
  }

  public get choice(): WebViewDownloads {
    return this.rules.choice;
  }

  public get allowsPicture(): boolean {
    return this.choice !== WebViewDownloads.Refuse && this.permit !== WebViewDownloadPermit.Refuse;
  }

  public open(rules: WebViewDownloadRules, dropWaiting: () => void): void {
    this.rules = rules;
    this.dropWaiting = dropWaiting;
    this.forgetPermit();
  }

  public choose(choice: WebViewDownloads): void {
    this.rules = new WebViewDownloadRules(choice, this.rules.waitsWithoutPress, this.rules.needsPermit);
    if (choice === WebViewDownloads.Refuse)
      this.dropPending();
  }

  public setPermit(permit: WebViewDownloadPermit): void {
    this.permit = permit;
    if (permit === WebViewDownloadPermit.Refuse)
      this.dropPending();
  }

  public forgetPermit(): void {
    if (this.rules.needsPermit)
      this.setPermit(WebViewDownloadPermit.Refuse);
  }

  public notePress(): void {
    this.press = this.now();
    this.pressed = 0;
  }

  public expect(load: WebViewAskedLoad | null): void {
    this.load = load;
  }

  public expectPicture(mark: string, address: string): void {
    this.pictures.set(mark, { address, until: this.now() + Resources.pictureMarkLifetime });
    for (const oldest of [...this.pictures.keys()].slice(0, Math.max(0, this.pictures.size - Resources.pictureMarkLimit)))
      this.pictures.delete(oldest);
  }

  public dropPicture(mark: string): void {
    this.pictures.delete(mark);
  }

  public noteFailure(url: string): void {
    if (this.load?.isAt(url))
      this.load = null;
  }

  public noteDocument(url: string): void {
    this.noteFailure(url);
    if (this.permit === WebViewDownloadPermit.Wait)
      this.permit = WebViewDownloadPermit.Allow;
    this.dropPending();
  }

  public noteCrash(): void {
    this.load = null;
    this.dropPending();
  }

  public take(url: string, asked: string = url): WebViewDownloadVerdict {
    const now = this.now();
    const end = asked.lastIndexOf(Resources.pictureMarkStart);
    if (end >= 0)
      return this.takePicture(asked.slice(end), asked.slice(0, end), now) ? WebViewDownloadVerdict.Picture : WebViewDownloadVerdict.Refuse;
    this.requests = this.requests.filter(t => now - t < Resources.downloadRequestMilliseconds);
    if (this.choice === WebViewDownloads.Refuse || this.permit === WebViewDownloadPermit.Refuse || this.requests.length >= Resources.downloadRequestLimit)
      return WebViewDownloadVerdict.Refuse;
    const isAsked = this.load?.isAt(url) === true;
    const isPressed = !isAsked && this.isPressed(now);
    const isWaiting = this.permit === WebViewDownloadPermit.Wait || (!isAsked && !isPressed && this.rules.waitsWithoutPress);
    if (!isAsked && !isPressed && !isWaiting && this.unpressed >= Resources.unpressedDownloadLimit)
      return WebViewDownloadVerdict.Refuse;
    this.requests = [...this.requests, now];
    if (isAsked)
      this.load = null;
    if (isWaiting)
      return WebViewDownloadVerdict.Wait;
    if (isPressed)
      this.pressed += 1;
    else if (!isAsked)
      this.unpressed += 1;
    return WebViewDownloadVerdict.Start;
  }

  private dropPending(): void {
    this.pictures.clear();
    this.dropWaiting();
  }

  private takePicture(mark: string, address: string, now: number): boolean {
    const expected = this.pictures.get(mark);
    this.pictures.delete(mark);
    return this.allowsPicture && !Object.isUndefined(expected) && expected.address === WebViewAskedLoad.withoutFragment(address) && now < expected.until;
  }

  private isPressed(now: number): boolean {
    return !Object.isUndefined(this.press) && now - this.press <= Resources.recentInputMilliseconds && this.pressed < Resources.pressedDownloadLimit;
  }
}
