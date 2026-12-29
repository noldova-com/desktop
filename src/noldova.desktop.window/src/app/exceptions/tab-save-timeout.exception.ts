/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../resources.js";
import { WindowPartFailureException } from "./window-part-failure.exception.js";

export class TabSaveTimeoutException extends WindowPartFailureException {
  public override readonly name: string = "TabSaveTimeoutException";

  public constructor(moduleId: string) {
    super(Resources.tabSaveTimedOut, moduleId);
  }
}
