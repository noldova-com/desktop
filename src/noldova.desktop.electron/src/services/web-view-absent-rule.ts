/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";

export class WebViewAbsentRule {
  public static async removeAsync(contents: IWebViewContents, session?: string): Promise<void> {
    await contents.debugger.sendCommand(Resources.addScriptMethod, { [Resources.sourceField]: Resources.absentInPageScript, [Resources.runImmediatelyField]: true }, session);
  }

  public static async removeFromWorkerAsync(contents: IWebViewContents, session: string): Promise<void> {
    await contents.debugger.sendCommand(Resources.evaluateMethod, { [Resources.expressionField]: Resources.absentInWorkerScript, [Resources.silentField]: true }, session);
  }
}
