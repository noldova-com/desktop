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
import { Resources } from "../resources.js";

export class WebViewFocusedFrame {
  private readonly guest: IWebViewContents;
  private readonly sessions: ReadonlyMap<string, string>;
  private readonly ended: AbortSignal;
  private readonly visited: Set<string | undefined> = new Set();
  private session: string | undefined;
  private frame: string = String.empty;
  private context: number = 0;

  private constructor(guest: IWebViewContents, sessions: ReadonlyMap<string, string>, ended: AbortSignal) {
    this.guest = guest;
    this.sessions = sessions;
    this.ended = ended;
  }

  public static async findSessionAsync(guest: IWebViewContents, sessions: ReadonlyMap<string, string>, ended: AbortSignal): Promise<string | undefined> {
    const search = new WebViewFocusedFrame(guest, sessions, ended);
    try {
      return await search.findAsync();
    }
    finally {
      search.release();
    }
  }

  private async findAsync(): Promise<string | undefined> {
    const tree = await this.sendAsync(Resources.getFrameTreeMethod, {});
    let focused = await this.enterAsync(tree.readObject(Resources.frameTreeField).readObject(Resources.frameField).readString(Resources.idField));
    while (!Object.isNull(focused)) {
      const node = (await this.sendAsync(Resources.describeNodeMethod, { [Resources.objectIdField]: focused })).readObject(Resources.nodeField);
      const frame = node.hasField(Resources.frameIdField) ? node.readString(Resources.frameIdField) : this.frame;
      focused = frame === this.frame ? await this.readShadowAsync(node) : await this.enterAsync(frame);
    }
    return this.session;
  }

  private async enterAsync(frame: string): Promise<string | null> {
    this.frame = frame;
    this.session = this.sessions.get(frame) ?? this.session;
    const world = await this.sendAsync(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.focusWorld });
    this.context = world.readNumber(Resources.executionContextIdField);
    return WebViewFocusedFrame.readObjectId(await this.sendAsync(Resources.evaluateMethod, {
      [Resources.contextIdField]: this.context,
      [Resources.expressionField]: Resources.focusedElementScript,
      [Resources.objectGroupField]: Resources.focusWorld
    }));
  }

  private async readShadowAsync(node: JsonReader): Promise<string | null> {
    const roots = node.hasField(Resources.shadowRootsField) ? node.readObjectArray(Resources.shadowRootsField) : [];
    const root = roots.find(t => t.readString(Resources.shadowRootTypeField) !== Resources.engineShadowRoot);
    if (Object.isUndefined(root))
      return null;
    const resolved = await this.sendAsync(Resources.resolveNodeMethod, {
      [Resources.backendNodeIdField]: root.readNumber(Resources.backendNodeIdField),
      [Resources.executionContextIdField]: this.context,
      [Resources.objectGroupField]: Resources.focusWorld
    });
    return WebViewFocusedFrame.readObjectId(await this.sendAsync(Resources.callFunctionMethod, {
      [Resources.objectIdField]: resolved.readObject(Resources.objectField).readString(Resources.objectIdField),
      [Resources.functionDeclarationField]: Resources.focusedInRootScript,
      [Resources.objectGroupField]: Resources.focusWorld
    }));
  }

  private async sendAsync(method: string, params: JsonObject): Promise<JsonReader> {
    this.ended.throwIfAborted();
    this.visited.add(this.session);
    return JsonReader.fromValue(await this.guest.debugger.sendCommand(method, params, this.session));
  }

  private release(): void {
    for (const session of this.visited)
      void this.guest.debugger.sendCommand(Resources.releaseObjectGroupMethod, { [Resources.objectGroupField]: Resources.focusWorld }, session).catch(() => undefined);
  }

  private static readObjectId(answer: JsonReader): string | null {
    const result = answer.readObject(Resources.resultField);
    return result.hasField(Resources.objectIdField) ? result.readString(Resources.objectIdField) : null;
  }
}
