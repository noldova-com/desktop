/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";

export class WebViewFileRule {
  public static async refuseChoosersAsync(contents: IWebViewContents, session?: string): Promise<void> {
    await contents.debugger.sendCommand(Resources.interceptFileChooserMethod, { [Resources.enabledField]: true }, session);
  }

  public static async refuseDropsAsync(contents: IWebViewContents, note: (reason: string) => void, session?: string): Promise<void> {
    try {
      await Promise.all([
        WebViewFileRule.bindAsync(contents, session),
        contents.debugger.sendCommand(Resources.addScriptMethod,
          { [Resources.sourceField]: Resources.fileDropScript, [Resources.worldNameField]: Resources.fileWorld, [Resources.runImmediatelyField]: true }, session)
      ]);
    }
    catch (error) {
      WebViewFileRule.noteFailure(String(error), Resources.goneFrameErrors, note);
    }
  }

  public static async refuseDropsOnPageAsync(contents: IWebViewContents, note: (reason: string) => void, frame: string, session?: string): Promise<void> {
    try {
      const world = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.createIsolatedWorldMethod,
        { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.fileWorld }, session));
      if (!world.hasField(Resources.executionContextIdField))
        return;
      await Promise.all([
        WebViewFileRule.bindAsync(contents, session),
        contents.debugger.sendCommand(Resources.evaluateMethod, {
          [Resources.contextIdField]: world.readNumber(Resources.executionContextIdField),
          [Resources.expressionField]: Resources.fileDropScript,
          [Resources.silentField]: true
        }, session)
      ]);
    }
    catch (error) {
      WebViewFileRule.noteFailure(String(error), Resources.goneFilePageErrors, note);
    }
  }

  public static isDrop(method: string, params: unknown): boolean {
    return method === Resources.bindingCalledEvent && JsonReader.fromValue(params).readString(Resources.nameField) === Resources.fileBinding;
  }

  private static async bindAsync(contents: IWebViewContents, session?: string): Promise<void> {
    await contents.debugger.sendCommand(Resources.addBindingMethod, { [Resources.nameField]: Resources.fileBinding, [Resources.executionContextNameField]: Resources.fileWorld }, session);
  }

  private static noteFailure(reason: string, gone: readonly string[], note: (reason: string) => void): void {
    if (!gone.some(t => reason.includes(t)))
      note(reason);
  }
}
