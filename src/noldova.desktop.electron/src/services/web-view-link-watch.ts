/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewLink } from "../models/web-view-link.js";
import type { WebViewPoint } from "../models/web-view-point.js";
import { Resources } from "../resources.js";

export class WebViewLinkWatch {
  private readonly tell: (link: WebViewLink | null) => void;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private isWatched: boolean = false;
  private isAgents: boolean = false;
  private isWaiting: boolean = false;
  private isInFrame: boolean = false;
  private corner: WebViewPoint | null = null;
  private pointer: WebViewPoint | null = null;
  private pageAddress: string | null = null;
  private frameAddress: string | null = null;
  private frameCorner: WebViewPoint | null = null;
  private agentAddress: string | null = null;
  private link: WebViewLink | null = null;
  private told: WebViewLink | null = null;

  public constructor(tell: (link: WebViewLink | null) => void, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.tell = tell;
    this.waitAsync = waitAsync;
  }

  public follow(isWatched: boolean): void {
    this.isWatched = isWatched;
    this.forget(true);
    this.link = null;
    this.told = null;
    if (isWatched)
      this.tell(null);
  }

  public note(address: string): void {
    if (!this.isWatched)
      return;
    const shown = address === String.empty ? null : WebViewLinkWatch.cut(address);
    if (this.isAgents || Object.isNull(shown))
      this.agentAddress = shown;
    const counted = shown === this.agentAddress ? null : shown;
    if (this.isInFrame) {
      this.frameAddress = counted;
      this.frameCorner = this.corner;
    }
    else
      this.pageAddress = counted;
    this.link = this.isAgents ? null : this.read();
    this.update();
  }

  public noteAgent(): void {
    this.isAgents = true;
  }

  public notePerson(pointer: WebViewPoint | null): void {
    this.isAgents = false;
    this.pointer = pointer ?? this.pointer;
    this.refresh();
  }

  public notePress(): void {
    this.agentAddress = null;
  }

  public noteMouse(corner: WebViewPoint): void {
    this.isInFrame = true;
    this.corner = corner;
  }

  public notePageMouse(): void {
    this.isInFrame = false;
    this.refresh();
  }

  public noteDocument(isMainFrame: boolean): void {
    this.forget(isMainFrame);
    this.refresh();
  }

  public end(): void {
    this.forget(true);
    this.link = null;
    this.update();
  }

  private get isTold(): boolean {
    return Object.isNull(this.link) ? Object.isNull(this.told) : this.link.isSameAs(this.told);
  }

  private read(): WebViewLink | null {
    const address = !this.isInFrame ? this.pageAddress : this.isInSameFrame() ? this.frameAddress : null;
    return Object.isNull(address) ? null : new WebViewLink(address, this.pointer);
  }

  private isInSameFrame(): boolean {
    return !Object.isNull(this.corner) && !Object.isNull(this.frameCorner) && this.corner.isBeside(this.frameCorner);
  }

  private forget(isMainFrame: boolean): void {
    this.frameAddress = null;
    if (isMainFrame) {
      this.pageAddress = null;
      this.agentAddress = null;
    }
  }

  private refresh(): void {
    if (this.isAgents)
      return;
    this.link = this.read();
    this.update();
  }

  private update(): void {
    if (this.isWaiting || this.isTold)
      return;
    this.isWaiting = true;
    void this.waitAsync(Resources.linkAddressInterval, new AbortController().signal).then(() => this.send());
  }

  private send(): void {
    this.isWaiting = false;
    if (this.isTold)
      return;
    this.told = this.link;
    this.tell(this.told);
  }

  private static cut(address: string): string {
    const half = Resources.linkAddressLimit / 2;
    return address.length <= Resources.linkAddressLimit ? address : `${address.slice(0, half - 1)}${Resources.linkAddressCut}${address.slice(-half)}`;
  }
}
