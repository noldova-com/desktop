/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IWebViewDebugger } from "../interfaces/i-web-view-debugger.js";
import { Resources } from "../resources.js";
import { WebViewLogins } from "./web-view-logins.js";
import { WebViewPressRule } from "./web-view-press-rule.js";

export class WebViewLinkSearch {
  private readonly debuggee: IWebViewDebugger;
  private readonly session: string | undefined;
  private readonly address: string;
  private readonly isFocusCounted: boolean;
  private readonly group: string = randomUUID();

  private constructor(debuggee: IWebViewDebugger, session: string | undefined, address: string, isFocusCounted: boolean) {
    this.debuggee = debuggee;
    this.session = session;
    this.address = address;
    this.isFocusCounted = isFocusCounted;
  }

  public static findAsync(debuggee: IWebViewDebugger, sessions: readonly string[], address: string, isFocusCounted: boolean): Promise<boolean> {
    return WebViewPressRule.findAsync([undefined, ...sessions].map(t => new WebViewLinkSearch(debuggee, t, address, isFocusCounted).findInPageAsync()));
  }

  private async findInPageAsync(): Promise<boolean> {
    try {
      const tree = await this.sendAsync(Resources.getFrameTreeMethod, {});
      const frames = WebViewPressRule.readFrames(tree.readObject(Resources.frameTreeField));
      return await WebViewPressRule.findAsync(frames.map(t => this.findInFrameAsync(t.readString(Resources.idField))));
    }
    catch {
      return false;
    }
    finally {
      void this.sendAsync(Resources.releaseObjectGroupMethod, { [Resources.objectGroupField]: this.group }).catch(() => undefined);
    }
  }

  private async findInFrameAsync(frame: string): Promise<boolean> {
    try {
      const world = await this.sendAsync(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.linkWorld });
      const context = world.readNumber(Resources.executionContextIdField);
      const found = await this.sendAsync(Resources.evaluateMethod, {
        [Resources.contextIdField]: context,
        [Resources.expressionField]: Resources.pointedLinksScript,
        [Resources.awaitPromiseField]: true,
        [Resources.objectGroupField]: this.group,
        [Resources.silentField]: true
      });
      return await this.isAmongAsync(WebViewLinkSearch.readId(found, Resources.resultField), context);
    }
    catch {
      return false;
    }
  }

  private async isAmongAsync(found: string, context: number): Promise<boolean> {
    const read = await this.callAsync(found, Resources.readLinksFunction, { [Resources.returnByValueField]: true });
    const answer = read.readObject(Resources.resultField).readObject(Resources.valueField);
    if (this.address === String.empty)
      return false;
    if (answer.readObjectArray(Resources.linksField).some(t => this.mayBe(t)))
      return true;
    return await WebViewPressRule.findAsync(Array.from({ length: answer.readNumber(Resources.hostsField) }, (_, index) => this.isInClosedRootAsync(found, index, context)));
  }

  private mayBe(link: JsonReader): boolean {
    const address = link.readNullableString(Resources.addressField);
    return (Object.isNull(address) || address === this.address || WebViewLogins.withoutLogin(address) === this.address) && (this.isFocusCounted || link.readBoolean(Resources.isPointedField));
  }

  private async isInClosedRootAsync(found: string, index: number, context: number): Promise<boolean> {
    try {
      const host = await this.callAsync(found, Resources.readLinkHostFunction, { [Resources.argumentsField]: [{ [Resources.valueField]: index }] });
      const node = (await this.sendAsync(Resources.describeNodeMethod, { [Resources.objectIdField]: WebViewLinkSearch.readId(host, Resources.resultField) })).readObject(Resources.nodeField);
      const roots = node.hasField(Resources.shadowRootsField) ? node.readObjectArray(Resources.shadowRootsField) : [];
      const root = roots.find(t => t.readString(Resources.shadowRootTypeField) === Resources.closedShadowRoot);
      if (Object.isUndefined(root))
        return false;
      const resolved = await this.sendAsync(Resources.resolveNodeMethod, {
        [Resources.backendNodeIdField]: root.readNumber(Resources.backendNodeIdField),
        [Resources.executionContextIdField]: context,
        [Resources.objectGroupField]: this.group
      });
      const inner = await this.callAsync(WebViewLinkSearch.readId(resolved, Resources.objectField), Resources.findLinksFunction, {});
      return await this.isAmongAsync(WebViewLinkSearch.readId(inner, Resources.resultField), context);
    }
    catch {
      return false;
    }
  }

  private callAsync(target: string, code: string, options: object): Promise<JsonReader> {
    return this.sendAsync(Resources.callFunctionMethod, {
      [Resources.objectIdField]: target,
      [Resources.functionDeclarationField]: code,
      [Resources.objectGroupField]: this.group,
      [Resources.silentField]: true,
      ...options
    });
  }

  private async sendAsync(method: string, params: object): Promise<JsonReader> {
    return JsonReader.fromValue(await this.debuggee.sendCommand(method, params, this.session));
  }

  private static readId(answer: JsonReader, field: string): string {
    return answer.readObject(field).readString(Resources.objectIdField);
  }
}
