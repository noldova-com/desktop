/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MessageBoxOptions } from "electron";

import "@noldova/context.core";

import { WebViewBoxKind } from "../enums/web-view-box-kind.js";
import { WebViewBoxOutcome } from "../enums/web-view-box-outcome.js";
import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { WebViewBox } from "../models/web-view-box.js";
import { Resources } from "../resources.js";
import { WebViewBoxes } from "./web-view-boxes.js";

export class WebViewPopUpBoxes {
  private readonly window: IPopUpWindow;
  private readonly boxes: WebViewBoxes;
  private shown: AbortController = new AbortController();

  public constructor(window: IPopUpWindow, isAllowed: () => boolean, noteRefused: (origin: string | null) => void,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, now: () => number) {
    this.window = window;
    this.boxes = new WebViewBoxes(t => void this.showAsync(t), () => this.shown.abort(), noteRefused, waitAsync, now);
    const contents: IWebViewContents = window.contents;
    contents.takeDialogs((request, answer) => this.boxes.ask(request, contents.readOrigin(), isAllowed() && request.kind !== WebViewBoxKind.Prompt, answer), () => this.boxes.end());
    contents.on(Resources.didNavigateEvent, () => this.boxes.noteDocument());
    contents.on(Resources.renderProcessGoneEvent, () => this.boxes.end());
    window.on(Resources.closedEvent, () => this.boxes.close());
  }

  public end(): void {
    this.boxes.end();
  }

  public leave(): void {
    this.boxes.leave(false, null);
  }

  public stay(): void {
    this.boxes.stay();
  }

  public close(): void {
    this.boxes.close();
  }

  private async showAsync(box: WebViewBox): Promise<void> {
    const shown = new AbortController();
    this.shown = shown;
    this.boxes.receive(box.id, WebViewBoxOutcome.Shown, String.empty, false);
    try {
      const answer = await this.window.askAsync(WebViewPopUpBoxes.describe(box, shown.signal));
      this.boxes.receive(box.id, answer.response === 0 ? WebViewBoxOutcome.Accepted : WebViewBoxOutcome.Dismissed, String.empty, answer.checkboxChecked);
    }
    catch {
      this.boxes.receive(box.id, WebViewBoxOutcome.Dismissed, String.empty, false);
    }
  }

  private static describe(box: WebViewBox, signal: AbortSignal): MessageBoxOptions {
    const isConfirm = box.kind === WebViewBoxKind.Confirm;
    return {
      type: Resources.noneBoxType,
      message: Resources.formatPopUpBoxTitle(box.host, isConfirm),
      detail: WebViewPopUpBoxes.cut(box.text),
      buttons: isConfirm ? [Resources.okButton, Resources.cancelButton] : [Resources.okButton],
      defaultId: 0,
      cancelId: isConfirm ? 1 : 0,
      noLink: true,
      signal,
      ...box.offersStop ? { checkboxLabel: Resources.stopBoxesLabel } : {}
    };
  }

  private static cut(text: string): string {
    const kept = text.split(Resources.lineBreak).slice(0, Resources.popUpBoxLineLimit).join(Resources.lineBreak).slice(0, Resources.popUpBoxTextLimit);
    return kept.length < text.length ? `${kept}${Resources.trayEllipsis}` : kept;
  }
}
