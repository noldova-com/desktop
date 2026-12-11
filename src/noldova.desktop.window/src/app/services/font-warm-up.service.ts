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
    const handle = requestIdleCallback(() => void this.warmAsync());
    return () => cancelIdleCallback(handle);
  }

  public async warmAsync(): Promise<void> {
    const unloaded = [...document.fonts].filter(t => t.status === Resources.unloadedFontStatus);
    await Promise.allSettled(unloaded.map(t => t.load()));
    const line = document.createElement("span");
    line.textContent = Resources.fallbackFontText;
    line.style.cssText = Resources.fallbackFontStyle;
    line.ariaHidden = "true";
    document.body.append(line);
    line.getBoundingClientRect();
    line.remove();
  }
}
