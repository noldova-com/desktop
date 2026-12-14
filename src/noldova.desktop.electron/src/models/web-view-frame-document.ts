/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewMenuFrame } from "../interfaces/i-web-view-menu-frame.js";
import { Resources } from "../resources.js";

export class WebViewFrameDocument {
  private readonly frame: IWebViewMenuFrame;
  private readonly processId: number;
  private readonly routingId: number;

  public constructor(frame: IWebViewMenuFrame) {
    this.frame = frame;
    this.processId = frame.processId;
    this.routingId = frame.routingId;
  }

  public static list(frame: IWebViewMenuFrame | null): readonly WebViewFrameDocument[] {
    return Object.isNull(frame) ? [] : [new WebViewFrameDocument(frame), ...WebViewFrameDocument.list(frame.parent)];
  }

  public get isCurrent(): boolean {
    return !this.frame.isDestroyed() && !this.frame.detached && this.isIn(this.frame.processId, this.frame.routingId);
  }

  public async focusFieldAsync(): Promise<boolean> {
    return await this.frame.executeJavaScript(Resources.menuFocusScript).catch(() => false) === true;
  }

  public isIn(processId: number, routingId: number): boolean {
    return this.processId === processId && this.routingId === routingId;
  }
}
