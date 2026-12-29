/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, inject } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { PageSheets } from "../models/page-sheets.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class LostFontService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly asked: Set<string> = new Set<string>();

  public listen(): () => void {
    const closed = new AbortController();
    document.fonts.addEventListener(Resources.fontsFailedEvent, () => this.askAgain(), { signal: closed.signal });
    this.askAgain();
    return () => closed.abort();
  }

  private askAgain(): void {
    const lost = new Set([...document.fonts].filter(t => t.status === Resources.failedFontStatus).map(t => LostFontService.describe(t.family, [t.weight, t.style, t.unicodeRange])).filter(t => !this.asked.has(t)));
    if (lost.size === 0)
      return;
    if (this.asked.size === 0)
      this.bridge.logError(null, Resources.formatLostFileAskedAgain(Resources.fontFile));
    for (const face of lost)
      this.asked.add(face);
    for (const sheet of document.styleSheets)
      for (const [index, rule] of PageSheets.rulesOf(sheet).entries())
        if (rule instanceof CSSFontFaceRule && lost.has(LostFontService.describeRule(rule))) {
          sheet.deleteRule(index);
          sheet.insertRule(rule.cssText, index);
        }
  }

  private static describeRule(rule: CSSFontFaceRule): string {
    return LostFontService.describe(rule.style.getPropertyValue(Resources.fontFamilyProperty),
      Object.entries(Resources.fontFaceDefaults).map(([name, value]) => rule.style.getPropertyValue(name) || value));
  }

  private static describe(family: string, values: readonly string[]): string {
    return [family.replace(Resources.quotePattern, String.empty), ...values].join(Resources.fontFieldSeparator);
  }
}
