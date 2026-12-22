/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewSiteUse {
  private readonly isAsked: boolean;
  private readonly report: (origin: string) => void;
  private unusedOrigin: string | null = null;
  private isTapping: boolean = false;

  public constructor(isAsked: boolean, report: (origin: string) => void) {
    this.isAsked = isAsked;
    this.report = report;
  }

  public noteDocument(url: string): void {
    const origin = URL.parse(url)?.origin ?? Resources.nullOrigin;
    this.unusedOrigin = WebViewOriginCheck.isSiteOrigin(origin) ? origin : null;
    this.isTapping = false;
  }

  public forgetDocument(): void {
    this.unusedOrigin = null;
  }

  public noteTouch(type: string, isPersons: boolean): void {
    if (type !== Resources.touchEndType && !Resources.tapBreakTypes.includes(type))
      return;
    const isTap = this.isTapping && type === Resources.touchEndType && isPersons;
    this.isTapping = false;
    if (isTap)
      this.noteUse();
  }

  public notePress(type: string, isHeld: boolean): void {
    if (type === Resources.touchStartType)
      this.isTapping = true;
    else if (!isHeld)
      this.noteUse();
  }

  private noteUse(): void {
    const origin = this.unusedOrigin;
    if (Object.isNull(origin) || !this.isAsked)
      return;
    this.unusedOrigin = null;
    this.report(origin);
  }
}
