/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class FontWarmUpService {
  public listen(): () => void {
    const closed = new AbortController();
    const line = new AbortController();
    closed.signal.addEventListener(Resources.abortEvent, () => line.abort(), { once: true });
    for (const type of Resources.interactionEvents)
      document.addEventListener(type, () => line.abort(), { capture: true, signal: line.signal });
    FontWarmUpService.whenIdle(closed.signal, () => void FontWarmUpService.warmAsync(line));
    return () => closed.abort();
  }

  private static whenIdle(signal: AbortSignal, work: () => void): void {
    if (signal.aborted)
      return;
    const handle = requestIdleCallback(() => work());
    signal.addEventListener(Resources.abortEvent, () => cancelIdleCallback(handle), { once: true });
  }

  private static async warmAsync(line: AbortController): Promise<void> {
    const unloaded = [...document.fonts].filter(t => t.status === Resources.unloadedFontStatus);
    await Promise.allSettled(unloaded.map(t => t.load()));
    FontWarmUpService.whenIdle(line.signal, () => {
      FontWarmUpService.layOutLine();
      line.abort();
    });
  }

  private static layOutLine(): void {
    const line = document.createElement("span");
    line.textContent = Resources.fallbackFontText;
    line.style.cssText = Resources.fallbackFontStyle;
    line.ariaHidden = "true";
    document.body.append(line);
    line.getBoundingClientRect();
    line.remove();
  }
}
