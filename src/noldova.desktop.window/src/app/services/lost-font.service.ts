/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { PageSheets } from "../models/page-sheets.js";

@Injectable({ providedIn: "root" })
export class LostFontService {
  public listen(): () => void {
    const closed = new AbortController();
    const asked = new Set<string>();
    document.fonts.addEventListener(Resources.fontsFailedEvent, () => LostFontService.askAgain(asked), { signal: closed.signal });
    LostFontService.askAgain(asked);
    return () => closed.abort();
  }

  private static askAgain(asked: Set<string>): void {
    const lost = new Set([...document.fonts].filter(t => t.status === Resources.failedFontStatus).map(t => LostFontService.nameOf(t.family)).filter(t => !asked.has(t)));
    if (lost.size === 0)
      return;
    for (const family of lost)
      asked.add(family);
    for (const sheet of document.styleSheets)
      for (const [index, rule] of PageSheets.rulesOf(sheet).entries())
        if (rule instanceof CSSFontFaceRule && lost.has(LostFontService.nameOf(rule.style.getPropertyValue(Resources.fontFamilyProperty)))) {
          sheet.deleteRule(index);
          sheet.insertRule(rule.cssText, index);
        }
  }

  private static nameOf(family: string): string {
    return family.replace(Resources.quotePattern, String.empty);
  }
}
