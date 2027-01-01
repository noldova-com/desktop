/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { OpenWindow } from "../services/open-window.js";

export class TurnOffAttempt {
  public readonly asker: OpenWindow;
  public readonly moduleIds: readonly string[];
  public hasLateText: boolean = false;
  public isWriting: boolean = false;

  public constructor(asker: OpenWindow, moduleIds: readonly string[]) {
    this.asker = asker;
    this.moduleIds = moduleIds;
  }
}
