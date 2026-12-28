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
import type { IWebViewFrameWorld } from "../interfaces/i-web-view-frame-world.js";
import type { IWebViewMagnifyMove } from "../interfaces/i-web-view-magnify-move.js";
import type { IWebViewPlace } from "../interfaces/i-web-view-place.js";
import type { IWebViewSwipeMove } from "../interfaces/i-web-view-swipe-move.js";
import { Resources } from "../resources.js";

export class WebViewFrameRoom {
  private readonly frames: Map<string, IWebViewFrameWorld> = new Map();

  public get worlds(): readonly IWebViewFrameWorld[] {
    return [...this.frames.values()];
  }

  public show(id: string, parent: string | null, session: string): IWebViewFrameWorld {
    const shown: IWebViewFrameWorld = { id, parent, session, context: null };
    this.forget(id);
    this.frames.set(id, shown);
    return shown;
  }

  public note(shown: IWebViewFrameWorld, world: unknown): void {
    if (this.frames.get(shown.id) === shown)
      this.frames.set(shown.id, { ...shown, context: JsonReader.fromValue(world).readNumber(Resources.executionContextIdField) });
  }

  public leave(id: string, session: string): void {
    if (this.frames.get(id)?.session === session)
      this.forget(id);
  }

  public endSession(session: string): void {
    for (const frame of this.frames.values())
      if (frame.session === session)
        this.forget(frame.id);
  }

  public reset(): void {
    this.frames.clear();
  }

  public async keepsAsync(guest: IWebViewContents, move: IWebViewSwipeMove, since: number): Promise<boolean> {
    let child = [...this.frames.values()].find(t => t.session === move.session && t.context === move.context);
    while (!Object.isUndefined(child) && !Object.isNull(child.parent)) {
      const parent = this.frames.get(child.parent);
      if (Object.isUndefined(parent) || Object.isNull(parent.context) || (await WebViewFrameRoom.askAroundAsync(guest, child.id, parent, Resources.formatKeepsSideways(move.sideways, since))).readBoolean(Resources.valueField))
        return true;
      child = parent;
    }
    return Object.isUndefined(child);
  }

  public async findPlaceAsync(guest: IWebViewContents, move: IWebViewMagnifyMove): Promise<IWebViewPlace | null> {
    let place: IWebViewPlace = move;
    let child = [...this.frames.values()].find(t => t.session === move.session && t.context === move.context);
    while (!Object.isUndefined(child) && !Object.isNull(child.parent)) {
      const parent = this.frames.get(child.parent);
      if (Object.isUndefined(parent) || Object.isNull(parent.context))
        return null;
      const point = (await WebViewFrameRoom.askAroundAsync(guest, child.id, parent, Resources.formatFindPlace(place.x, place.y))).readObject(Resources.valueField);
      place = { x: point.readNumber(Resources.xField), y: point.readNumber(Resources.yField), context: parent.context };
      child = parent;
    }
    return Object.isUndefined(child) ? null : place;
  }

  private forget(id: string): void {
    this.frames.delete(id);
    for (const frame of this.frames.values())
      if (frame.parent === id)
        this.forget(frame.id);
  }

  private static async askAroundAsync(guest: IWebViewContents, child: string, parent: IWebViewFrameWorld, question: string): Promise<JsonReader> {
    const session = String.isNullOrWhitespace(parent.session) ? undefined : parent.session;
    const askAsync = async (method: string, params: object): Promise<JsonReader> => JsonReader.fromValue(await guest.debugger.sendCommand(method, params, session));
    try {
      const owner = await askAsync(Resources.getFrameOwnerMethod, { [Resources.frameIdField]: child });
      const node = await askAsync(Resources.resolveNodeMethod, {
        [Resources.backendNodeIdField]: owner.readNumber(Resources.backendNodeIdField),
        [Resources.executionContextIdField]: parent.context,
        [Resources.objectGroupField]: Resources.historyWorld
      });
      const answer = await askAsync(Resources.callFunctionMethod, {
        [Resources.objectIdField]: node.readObject(Resources.objectField).readString(Resources.objectIdField),
        [Resources.functionDeclarationField]: question,
        [Resources.returnByValueField]: true
      });
      return answer.readObject(Resources.resultField);
    }
    finally {
      void guest.debugger.sendCommand(Resources.releaseObjectGroupMethod, { [Resources.objectGroupField]: Resources.historyWorld }, session).catch(() => undefined);
    }
  }
}
