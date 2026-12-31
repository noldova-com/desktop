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
import type { IWebViewPermissionRequest } from "../interfaces/i-web-view-permission-request.js";
import { WebViewPagePress } from "../models/web-view-page-press.js";
import { Resources } from "../resources.js";

export class WebViewPressRule {
  public static wasPressedAsync(contents: IWebViewContents, request: IWebViewPermissionRequest, sessions: readonly string[]): Promise<boolean> {
    const asked = request.isMainFrame ? [undefined] : [undefined, ...sessions];
    return WebViewPressRule.findAsync(asked.map(t => WebViewPressRule.wasPressedInAsync(contents, request, t)));
  }

  public static async readPagePressAsync(contents: IWebViewContents): Promise<WebViewPagePress | null> {
    try {
      const tree = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.getFrameTreeMethod, {})).readObject(Resources.frameTreeField);
      return WebViewPagePress.fromJson(await WebViewPressRule.evaluateAsync(contents, tree.readObject(Resources.frameField).readString(Resources.idField), Resources.pagePressScript));
    }
    catch {
      return null;
    }
  }

  public static findAsync(answers: readonly Promise<boolean>[]): Promise<boolean> {
    return new Promise(resolve => {
      const told = answers.map(t => t.then(isPressed => {
        if (isPressed)
          resolve(true);
      }));
      void Promise.all(told).then(() => resolve(false));
    });
  }

  public static readFrames(tree: JsonReader): readonly JsonReader[] {
    return [tree.readObject(Resources.frameField), ...WebViewPressRule.readInner(tree)];
  }

  private static async wasPressedInAsync(contents: IWebViewContents, request: IWebViewPermissionRequest, session: string | undefined): Promise<boolean> {
    try {
      const tree = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.getFrameTreeMethod, {}, session)).readObject(Resources.frameTreeField);
      const inner = Object.isUndefined(session) ? WebViewPressRule.readInner(tree) : WebViewPressRule.readFrames(tree);
      const address = WebViewPressRule.withoutFragment(request.requestingUrl);
      const frames = request.isMainFrame ? [tree.readObject(Resources.frameField)] : inner.filter(t => WebViewPressRule.withoutFragment(t.readString(Resources.urlField)) === address);
      return await WebViewPressRule.findAsync(frames.map(t => WebViewPressRule.wasFramePressedAsync(contents, t.readString(Resources.idField), session)));
    }
    catch {
      return false;
    }
  }

  private static async wasFramePressedAsync(contents: IWebViewContents, frame: string, session: string | undefined): Promise<boolean> {
    try {
      return await WebViewPressRule.evaluateAsync(contents, frame, Resources.framePressedScript, session) === true;
    }
    catch {
      return false;
    }
  }

  private static async evaluateAsync(contents: IWebViewContents, frame: string, script: string, session?: string): Promise<unknown> {
    const world = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.createIsolatedWorldMethod,
      { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.fileWorld }, session));
    const answer = JsonReader.fromValue(await contents.debugger.sendCommand(Resources.evaluateMethod, {
      [Resources.contextIdField]: world.readNumber(Resources.executionContextIdField),
      [Resources.expressionField]: script,
      [Resources.returnByValueField]: true,
      [Resources.silentField]: true
    }, session));
    return answer.readObject(Resources.resultField).readValue(Resources.valueField);
  }

  private static readInner(tree: JsonReader): readonly JsonReader[] {
    return tree.hasField(Resources.childFramesField) ? tree.readObjectArray(Resources.childFramesField).flatMap(t => WebViewPressRule.readFrames(t)) : [];
  }

  private static withoutFragment(address: string): string {
    return address.split(Resources.hashPrefix, 1).join(String.empty);
  }
}
