/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class PageSheets {
  public static async askForLostAsync(): Promise<number> {
    const lost = [...document.head.querySelectorAll<HTMLLinkElement>(Resources.pageSheetSelector)].filter(t => Object.isNull(t.sheet) || PageSheets.rulesOf(t.sheet).length === 0);
    await Promise.all(lost.map(t => PageSheets.askAgainAsync(t)));
    return lost.length;
  }

  public static rulesOf(sheet: CSSStyleSheet): readonly CSSRule[] {
    try {
      return [...sheet.cssRules];
    }
    catch {
      return [];
    }
  }

  private static askAgainAsync(lost: HTMLLinkElement): Promise<void> {
    const again = document.importNode(lost);
    return new Promise<void>(resolve => {
      for (const type of Resources.fileEndEvents)
        again.addEventListener(type, () => resolve(), { once: true });
      lost.replaceWith(again);
    });
  }
}
