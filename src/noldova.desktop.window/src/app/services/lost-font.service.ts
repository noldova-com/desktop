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
  private readonly named: Set<string> = new Set<string>();

  public listen(): () => void {
    const closed = new AbortController();
    document.fonts.addEventListener(Resources.fontsFailedEvent, () => this.askAgain(), { signal: closed.signal });
    this.askAgain();
    return () => closed.abort();
  }

  private askAgain(): void {
    const lost = new Map([...document.fonts].filter(t => t.status === Resources.failedFontStatus)
      .map((t): [string, string] => [LostFontService.describe(t.family, [t.weight, t.style, t.unicodeRange]), LostFontService.nameOf(t.family)]).filter(([face]) => !this.asked.has(face)));
    if (lost.size === 0)
      return;
    for (const [face, family] of lost) {
      this.asked.add(face);
      if (!this.named.has(family))
        this.bridge.logError(null, Resources.formatLostFileAskedAgain(Resources.formatFontFile(family)));
      this.named.add(family);
    }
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

  private static nameOf(family: string): string {
    return family.replace(Resources.quotePattern, String.empty);
  }

  private static describe(family: string, values: readonly string[]): string {
    return [LostFontService.nameOf(family), ...values].join(Resources.fontFieldSeparator);
  }
}
