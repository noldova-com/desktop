/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewFrameWorld } from "../interfaces/i-web-view-frame-world.js";
import type { IWebViewSwipeMove } from "../interfaces/i-web-view-swipe-move.js";
import { Resources } from "../resources.js";

export class WebViewFrameRoom {
  private readonly frames: Map<unknown, IWebViewFrameWorld> = new Map();

  public note(frame: JsonObject, world: unknown, session: string = String.empty): void {
    this.frames.set(frame[Resources.idField], { frame, world: JsonReader.fromValue(world).toJson(), session });
  }

  public reset(): void {
    this.frames.clear();
  }

  public async keepsAsync(guest: IWebViewContents, move: IWebViewSwipeMove): Promise<boolean> {
    let child = [...this.frames.values()].find(t => t.session === move.session && t.world[Resources.executionContextIdField] === move.context);
    while (!Object.isUndefined(child) && !Object.isUndefined(child.frame[Resources.parentIdField])) {
      const parent = this.frames.get(child.frame[Resources.parentIdField]);
      if (Object.isUndefined(parent) || await WebViewFrameRoom.isKeptAroundAsync(guest, child, parent, move.sideways))
        return true;
      child = parent;
    }
    return Object.isUndefined(child);
  }

  private static async isKeptAroundAsync(guest: IWebViewContents, child: IWebViewFrameWorld, parent: IWebViewFrameWorld, sideways: number): Promise<boolean> {
    const askAsync = async (method: string, params: object): Promise<JsonReader> => JsonReader.fromValue(await guest.debugger.sendCommand(method, params, parent.session));
    try {
      const owner = await askAsync(Resources.getFrameOwnerMethod, { [Resources.frameIdField]: child.frame[Resources.idField] });
      const node = await askAsync(Resources.resolveNodeMethod, {
        [Resources.backendNodeIdField]: owner.readNumber(Resources.backendNodeIdField),
        [Resources.executionContextIdField]: parent.world[Resources.executionContextIdField],
        [Resources.objectGroupField]: Resources.historyWorld
      });
      const answer = await askAsync(Resources.callFunctionMethod, {
        [Resources.objectIdField]: node.readObject(Resources.objectField).readString(Resources.objectIdField),
        [Resources.functionDeclarationField]: Resources.formatKeepsSideways(sideways),
        [Resources.returnByValueField]: true
      });
      return answer.readObject(Resources.resultField).readBoolean(Resources.valueField);
    }
    finally {
      void guest.debugger.sendCommand(Resources.releaseObjectGroupMethod, { [Resources.objectGroupField]: Resources.historyWorld }, parent.session).catch(() => undefined);
    }
  }
}
