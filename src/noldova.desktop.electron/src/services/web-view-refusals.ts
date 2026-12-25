/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewRefusalWindow } from "../models/web-view-refusal-window.js";
import { Resources } from "../resources.js";

export class WebViewRefusals {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly report: (request: string, origin: string) => void;
  private readonly windows: Map<string, WebViewRefusalWindow> = new Map();

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, report: (request: string, origin: string) => void) {
    this.waitAsync = waitAsync;
    this.report = report;
  }

  public note(request: string, origin: string, actions: number): void {
    const window = this.windows.get(WebViewRefusals.identify(request, origin));
    if (window?.actions === actions) {
      window.isHeld = true;
      return;
    }
    window?.end.abort();
    this.open(request, origin, actions);
  }

  public forgetHeld(): void {
    for (const window of this.windows.values())
      window.isHeld = false;
  }

  public close(): void {
    for (const window of this.windows.values())
      window.end.abort();
    this.windows.clear();
  }

  private static identify(request: string, origin: string): string {
    return JSON.stringify([request, origin]);
  }

  private open(request: string, origin: string, actions: number): void {
    const window = new WebViewRefusalWindow(request, origin, actions);
    this.windows.set(WebViewRefusals.identify(request, origin), window);
    this.waitAsync(Resources.refusalMilliseconds, window.end.signal).then(() => this.finish(window), () => undefined);
    this.report(request, origin);
  }

  private finish(window: WebViewRefusalWindow): void {
    if (window.end.signal.aborted)
      return;
    if (window.isHeld)
      this.open(window.request, window.origin, window.actions);
    else
      this.windows.delete(WebViewRefusals.identify(window.request, window.origin));
  }
}
