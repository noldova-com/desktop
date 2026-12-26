/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException, type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { CaughtFailure } from "../models/caught-failure.js";
import { Resources } from "../resources.js";

export class WebViewFrameWorld {
  private readonly name: string;

  public constructor(name: string) {
    this.name = name;
  }

  public static async listFramesAsync(guest: IWebViewContents, session?: string): Promise<readonly string[]> {
    const tree = WebViewFrameWorld.readObject(await guest.debugger.sendCommand(Resources.getFrameTreeMethod, {}, session).catch(() => null));
    return WebViewFrameWorld.readFrameIds(tree?.[Resources.frameTreeField]);
  }

  public evaluateAsync(guest: IWebViewContents, frameId: string, expression: string, session?: string): Promise<JsonValue | undefined> {
    return guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frameId, [Resources.worldNameField]: this.name }, session)
      .then(world => guest.debugger.sendCommand(Resources.evaluateMethod, {
        [Resources.contextIdField]: WebViewFrameWorld.readObject(world)?.[Resources.executionContextIdField],
        [Resources.expressionField]: expression,
        [Resources.awaitPromiseField]: true,
        [Resources.returnByValueField]: true
      }, session))
      .then(evaluated => WebViewFrameWorld.readObject(WebViewFrameWorld.readObject(evaluated)?.[Resources.resultField])?.[Resources.valueField], () => undefined);
  }

  private static readFrameIds(value: JsonValue | undefined): string[] {
    const node = WebViewFrameWorld.readObject(value);
    const id = WebViewFrameWorld.readObject(node?.[Resources.frameField])?.[Resources.idField];
    const children = node?.[Resources.childFramesField];
    return [...Object.isString(id) ? [id] : [], ...Array.isArray(children) ? children.flatMap(t => WebViewFrameWorld.readFrameIds(t)) : []];
  }

  private static readObject(value: unknown): JsonObject | null {
    try {
      return JsonReader.fromValue(value).toJson();
    }
    catch (error) {
      CaughtFailure.expect(error, JsonException);
      return null;
    }
  }
}
