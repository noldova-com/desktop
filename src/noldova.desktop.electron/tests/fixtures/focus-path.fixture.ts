/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import type { FakeWebViewDebugger } from "./fake-web-view-debugger.fixture.js";

export class FocusPathFixture {
  private readonly path: readonly JsonObject[];
  private step: number = 0;

  private constructor(path: readonly JsonObject[]) {
    this.path = path;
  }

  public static install(target: FakeWebViewDebugger, path: readonly JsonObject[]): void {
    const focus = new FocusPathFixture(path);
    target.replies.set("Page.getFrameTree", () => {
      focus.step = 0;
      return Promise.resolve({ frameTree: { frame: { id: "main" } } });
    });
    target.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    target.replies.set("Runtime.evaluate", () => focus.nextAsync());
    target.replies.set("Runtime.callFunctionOn", () => focus.nextAsync());
    target.replies.set("DOM.resolveNode", () => Promise.resolve({ object: { objectId: "root" } }));
    target.replies.set("DOM.describeNode", () => Promise.resolve({ node: focus.path[focus.step - 1] }));
  }

  private nextAsync(): Promise<JsonObject> {
    this.step += 1;
    return Promise.resolve({ result: this.step > this.path.length ? { type: "object" } : { type: "object", objectId: String(this.step) } });
  }
}
