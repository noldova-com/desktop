/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";

export class WebViewHiddenVideo {
  private readonly guest: IWebViewContents;
  private readonly context: number;
  private readonly session: string | undefined;
  private readonly group: string = randomUUID();

  private constructor(guest: IWebViewContents, context: number, session: string | undefined) {
    this.guest = guest;
    this.context = context;
    this.session = session;
  }

  public static async followAsync(guest: IWebViewContents, context: number, session: string | undefined): Promise<void> {
    const search = new WebViewHiddenVideo(guest, context, session);
    try {
      await search.findAsync();
    }
    finally {
      void guest.debugger.sendCommand(Resources.releaseObjectGroupMethod, { [Resources.objectGroupField]: search.group }, session).catch(() => undefined);
    }
  }

  private async findAsync(): Promise<void> {
    let holder = WebViewHiddenVideo.readObjectId(await this.sendAsync(Resources.evaluateMethod, {
      [Resources.contextIdField]: this.context,
      [Resources.expressionField]: Resources.videoFollowScript,
      [Resources.objectGroupField]: this.group
    }));
    for (let depth = 0; depth < Resources.videoDepthLimit && !Object.isNull(holder); depth += 1)
      holder = await this.enterAsync(holder);
  }

  private async enterAsync(holder: string): Promise<string | null> {
    const node = (await this.sendAsync(Resources.describeNodeMethod, { [Resources.objectIdField]: holder })).readObject(Resources.nodeField);
    const roots = node.hasField(Resources.shadowRootsField) ? node.readObjectArray(Resources.shadowRootsField) : [];
    const root = roots.find(t => t.readString(Resources.shadowRootTypeField) !== Resources.engineShadowRoot);
    if (Object.isUndefined(root))
      return null;
    const resolved = await this.sendAsync(Resources.resolveNodeMethod, {
      [Resources.backendNodeIdField]: root.readNumber(Resources.backendNodeIdField),
      [Resources.executionContextIdField]: this.context,
      [Resources.objectGroupField]: this.group
    });
    return WebViewHiddenVideo.readObjectId(await this.sendAsync(Resources.callFunctionMethod, {
      [Resources.objectIdField]: resolved.readObject(Resources.objectField).readString(Resources.objectIdField),
      [Resources.functionDeclarationField]: Resources.videoFollowInRootScript,
      [Resources.objectGroupField]: this.group
    }));
  }

  private async sendAsync(method: string, params: JsonObject): Promise<JsonReader> {
    return JsonReader.fromValue(await this.guest.debugger.sendCommand(method, params, this.session));
  }

  private static readObjectId(answer: JsonReader): string | null {
    const result = answer.readObject(Resources.resultField);
    return result.hasField(Resources.objectIdField) ? result.readString(Resources.objectIdField) : null;
  }
}
