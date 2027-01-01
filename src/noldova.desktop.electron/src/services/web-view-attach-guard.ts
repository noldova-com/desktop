/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IPreventableEvent } from "../interfaces/i-preventable-event.js";
import type { IWebViewAttachParams } from "../interfaces/i-web-view-attach-params.js";
import type { IWebViewAttachPreferences } from "../interfaces/i-web-view-attach-preferences.js";
import { Resources } from "../resources.js";

export class WebViewAttachGuard {
  private readonly isAllowed: (windowId: number, partition: string) => boolean;
  private readonly claim: (windowId: number, partition: string, view: string) => boolean;
  private readonly log: (text: string) => void;
  private readonly startsSound: (windowId: number, partition: string, view: string) => boolean;

  public constructor(isAllowed: (windowId: number, partition: string) => boolean, claim: (windowId: number, partition: string, view: string) => boolean, log: (text: string) => void,
    startsSound: (windowId: number, partition: string, view: string) => boolean = () => false) {
    this.isAllowed = isAllowed;
    this.claim = claim;
    this.log = log;
    this.startsSound = startsSound;
  }

  public judge(contentsId: number, isGuest: boolean, event: IPreventableEvent, preferences: IWebViewAttachPreferences, params: IWebViewAttachParams): void {
    if (isGuest)
      return event.preventDefault();
    const partition = params.partition ?? String.empty;
    if (!this.isAllowed(contentsId, partition)) {
      event.preventDefault();
      return this.log(Resources.formatWebViewAttachRefused(contentsId, partition));
    }
    const view = WebViewAttachGuard.viewOf(params.webpreferences);
    params.src = !Object.isNull(view) && this.claim(contentsId, partition, view) ? String.empty : Resources.blankPage;
    delete preferences.noldovaView;
    delete preferences.preload;
    delete preferences.preloadURL;
    delete preferences.disableBlinkFeatures;
    delete preferences.enableBlinkFeatures;
    delete preferences.experimentalFeatures;
    preferences.nodeIntegration = false;
    preferences.nodeIntegrationInSubFrames = false;
    preferences.nodeIntegrationInWorker = false;
    preferences.contextIsolation = true;
    preferences.sandbox = true;
    preferences.webSecurity = true;
    preferences.allowRunningInsecureContent = false;
    preferences.webviewTag = false;
    preferences.navigateOnDragDrop = false;
    preferences.safeDialogs = true;
    preferences.disableHtmlFullscreenWindowResize = true;
    preferences.zoomMode = Resources.webViewZoomMode;
    preferences.transparent = false;
    preferences.autoplayPolicy = !Object.isNull(view) && this.startsSound(contentsId, partition, view) ? Resources.webViewFreeAutoplayPolicy : Resources.webViewAutoplayPolicy;
  }

  private static viewOf(webPreferences: string | undefined): string | null {
    const marker = Resources.webViewMarker;
    return Object.isUndefined(webPreferences) || !webPreferences.startsWith(marker) || webPreferences.length === marker.length ? null : webPreferences.slice(marker.length);
  }
}
