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
import type { KeptModuleText } from "./kept-module-text.js";
import type { SaveFailure } from "./save-failure.js";

export class QuitNotice {
  public readonly title: string;
  public readonly paragraphs: readonly string[];
  public readonly quitText: string;
  public readonly losesText: boolean;
  public readonly losses: readonly string[];

  public constructor(title: string, paragraphs: readonly string[], quitText: string, losesText: boolean, losses?: readonly string[]) {
    this.title = title;
    this.paragraphs = [...paragraphs];
    this.quitText = quitText;
    this.losesText = losesText;
    this.losses = [...losses ?? (losesText ? [JSON.stringify([title, ...paragraphs])] : [])];
  }

  public static ofWait(isQuit: boolean, losesText: boolean, kept: readonly KeptModuleText[], losses?: readonly string[]): QuitNotice {
    const paragraphs = isQuit ? [Resources.busyQuitting, Resources.quitNowChoice] : [Resources.formatBusyClosing(), Resources.closeNowChoice];
    return new QuitNotice(isQuit ? Resources.formatQuitNotYet() : Resources.windowNotClosedYet,
      [...paragraphs, ...QuitNotice.describeKept(kept), ...losesText ? [Resources.unsavedTextLost] : []], QuitNotice.quitTextOf(isQuit), losesText, losses);
  }

  public static ofFailures(
    isQuit: boolean, losesUnsavedText: boolean, failures: readonly SaveFailure[], kept: readonly KeptModuleText[], losses?: readonly string[]): QuitNotice {
    const losesText = losesUnsavedText || failures.some(t => !t.isKept);
    const all = Object.isUndefined(losses) ? undefined : [...losses, ...failures.filter(t => !t.isKept).map(t => JSON.stringify([t.title, t.text]))];
    const last = [...QuitNotice.describeKept(kept), ...losesText ? [isQuit ? Resources.lostByQuitting : Resources.lostByClosing] : []];
    const [first] = failures;
    if (failures.length === 1 && !Object.isUndefined(first))
      return new QuitNotice(first.title, [first.text, ...last], QuitNotice.quitTextOf(isQuit), losesText, all);
    return new QuitNotice(Resources.formatNotSaved(), [...failures.map(t => Resources.formatSaveFailure(t.title, t.text)), ...last], QuitNotice.quitTextOf(isQuit), losesText, all);
  }

  public toJson(): JsonObject {
    return {
      [Resources.titleField]: this.title,
      [Resources.paragraphsField]: [...this.paragraphs],
      [Resources.quitTextField]: this.quitText,
      [Resources.losesTextField]: this.losesText,
      [Resources.lossesField]: [...this.losses]
    };
  }

  public isCoveredBy(losses: unknown): boolean {
    const seen: readonly unknown[] = Array.isArray(losses) ? losses : [];
    return this.losses.every(t => seen.includes(t));
  }

  private static describeKept(kept: readonly KeptModuleText[]): readonly string[] {
    const sentences = [...new Set(kept.map(t => Resources.formatTextKept(t.text.name, t.text.hasFiles)))];
    const hidden = sentences.length - Resources.keptTextShownLimit;
    return hidden > 0 ? [...sentences.slice(0, Resources.keptTextShownLimit), Resources.formatMoreTextsKept(hidden)] : sentences;
  }

  private static quitTextOf(isQuit: boolean): string {
    return isQuit ? Resources.quitNowButton : Resources.closeNowButton;
  }
}
