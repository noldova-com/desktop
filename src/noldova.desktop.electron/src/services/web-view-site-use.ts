/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewUnusedPage } from "../models/web-view-unused-page.js";
import { Resources } from "../resources.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";
import { WebViewSite } from "./web-view-site.js";
import type { WebViewSound } from "./web-view-sound.js";

export class WebViewSiteUse {
  private readonly isAsked: boolean;
  private readonly report: (origin: string) => void;
  private readonly sound: WebViewSound;
  private unused: WebViewUnusedPage | null = null;
  private isTapping: boolean = false;

  public constructor(isAsked: boolean, report: (origin: string) => void, sound: WebViewSound) {
    this.isAsked = isAsked;
    this.report = report;
    this.sound = sound;
  }

  public noteDocument(contents: IWebViewContents, url: string): void {
    this.unused = new WebViewUnusedPage(contents, url, this.isAsked);
    this.sound.notePage(this.unused);
    this.isTapping = false;
  }

  public noteFailure(url: string): void {
    const page = this.unused;
    this.unused = Object.isNull(page) || !WebViewSite.isSame(page.address, url) ? null : new WebViewUnusedPage(page.contents, page.address, false);
  }

  public forgetDocument(): void {
    this.unused = null;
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
    const page = this.unused;
    if (Object.isNull(page))
      return;
    this.unused = null;
    this.sound.noteUse(page);
    const origin = URL.parse(page.address)?.origin ?? Resources.nullOrigin;
    if (page.isTold && WebViewOriginCheck.isSiteOrigin(origin))
      this.report(origin);
  }
}
