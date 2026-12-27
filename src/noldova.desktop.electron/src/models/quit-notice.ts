/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import type { SaveFailure } from "./save-failure.js";

export class QuitNotice {
  public readonly title: string;
  public readonly paragraphs: readonly string[];
  public readonly quitText: string;
  public readonly losesText: boolean;

  public constructor(title: string, paragraphs: readonly string[], quitText: string, losesText: boolean) {
    this.title = title;
    this.paragraphs = [...paragraphs];
    this.quitText = quitText;
    this.losesText = losesText;
  }

  public static ofWait(isQuit: boolean, hasUnsavedText: boolean): QuitNotice {
    const paragraphs = isQuit ? [Resources.busyQuitting, Resources.quitNowChoice] : [Resources.formatBusyClosing(), Resources.closeNowChoice];
    return new QuitNotice(isQuit ? Resources.formatQuitNotYet() : Resources.windowNotClosedYet, hasUnsavedText ? [...paragraphs, Resources.unsavedTextLost] : paragraphs,
      QuitNotice.quitTextOf(isQuit), hasUnsavedText);
  }

  public static ofFailures(isQuit: boolean, failures: readonly SaveFailure[]): QuitNotice {
    const lost = isQuit ? Resources.lostByQuitting : Resources.lostByClosing;
    const [first] = failures;
    if (failures.length === 1 && !Object.isUndefined(first))
      return new QuitNotice(first.title, [first.text, lost], QuitNotice.quitTextOf(isQuit), true);
    return new QuitNotice(Resources.formatNotSaved(), [...failures.map(t => Resources.formatSaveFailure(t.title, t.text)), lost], QuitNotice.quitTextOf(isQuit), true);
  }

  public toJson(): JsonObject {
    return {
      [Resources.titleField]: this.title,
      [Resources.paragraphsField]: [...this.paragraphs],
      [Resources.quitTextField]: this.quitText,
      [Resources.losesTextField]: this.losesText
    };
  }

  private static quitTextOf(isQuit: boolean): string {
    return isQuit ? Resources.quitNowButton : Resources.closeNowButton;
  }
}
