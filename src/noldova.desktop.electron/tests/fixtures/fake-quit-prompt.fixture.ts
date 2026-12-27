/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IQuitPrompt, QuitQuestion } from "@noldova/desktop.electron";

export class FakeQuitPrompt implements IQuitPrompt {
  public readonly shown: string[] = [];
  public readonly failures: string[] = [];
  public canShow: boolean = true;

  public show(question: QuitQuestion | null): boolean {
    if (!Object.isNullOrUndefined(question?.notice)) {
      this.shown.push(`notice ${question.notice.title}`);
      return this.canShow;
    }
    this.shown.push(Object.isNull(question) ? "none" : `${question.descriptions.join("+")}${question.isWaiting ? " waiting" : String.empty}${question.isUpdate ? " update" : String.empty}`);
    return this.canShow;
  }

  public tellUpdateFailure(reason: string): boolean {
    this.failures.push(reason);
    return this.canShow;
  }
}
