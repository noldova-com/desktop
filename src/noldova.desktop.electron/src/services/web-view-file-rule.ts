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

  public static async refuseDropsOnPageAsync(contents: IWebViewContents, note: (reason: string) => void, frame: string, takesFiles: boolean, session?: string): Promise<void> {
    try {
      const world = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.createIsolatedWorldMethod,
        { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.fileWorld }, session));
      if (!world.hasField(Resources.executionContextIdField))
        return;
      await Promise.all([
        WebViewFileRule.bindAsync(contents, session),
        contents.debugger.sendCommand(Resources.evaluateMethod, {
          [Resources.contextIdField]: world.readNumber(Resources.executionContextIdField),
          [Resources.expressionField]: Resources.formatFilePageScript(takesFiles),
          [Resources.silentField]: true
        }, session)
      ]);
    }
    catch (error) {
      WebViewFileRule.noteFailure(String(error), Resources.goneFilePageErrors, note);
    }
  }

  public static async changeDropsAsync(contents: IWebViewContents, note: (reason: string) => void, takesFiles: boolean, session?: string): Promise<void> {
    try {
      const tree = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.getFrameTreeMethod, {}, session));
      if (tree.hasField(Resources.frameTreeField))
        await Promise.all(WebViewFileRule.readFrames(tree.readObject(Resources.frameTreeField)).map(t => WebViewFileRule.changeFrameAsync(contents, note, t, takesFiles, session)));
    }
    catch (error) {
      WebViewFileRule.noteFailure(String(error), Resources.goneFilePageErrors, note);
    }
  }

  public static readRefusal(method: string, params: unknown): string | null {
    if (!WebViewFileRule.isDrop(method, params) || WebViewFileRule.isGiven(method, params))
      return null;
    return JsonReader.fromValue(params).readString(Resources.payloadField) === Resources.droppedFolderRequest ? Resources.droppedFolderRequest : Resources.fileChooserRequest;
  }

  public static isGiven(method: string, params: unknown): boolean {
    return WebViewFileRule.isDrop(method, params) && JsonReader.fromValue(params).readString(Resources.payloadField) === Resources.filesGivenNote;
  }

  private static async changeFrameAsync(contents: IWebViewContents, note: (reason: string) => void, frame: string, takesFiles: boolean, session?: string): Promise<void> {
    try {
      const world = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.createIsolatedWorldMethod,
        { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.fileWorld }, session));
      await contents.debugger.sendCommand(Resources.evaluateMethod, {
        [Resources.contextIdField]: world.readNumber(Resources.executionContextIdField),
        [Resources.expressionField]: Resources.formatFilesTakenScript(takesFiles),
        [Resources.silentField]: true
      }, session);
    }
    catch (error) {
      WebViewFileRule.noteFailure(String(error), Resources.goneFilePageErrors, note);
    }
  }

  private static readFrames(tree: JsonReader): readonly string[] {
    const inner = tree.hasField(Resources.childFramesField) ? tree.readObjectArray(Resources.childFramesField) : [];
    return [tree.readObject(Resources.frameField).readString(Resources.idField), ...inner.flatMap(t => WebViewFileRule.readFrames(t))];
  }

  private static isDrop(method: string, params: unknown): boolean {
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
