/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

import { FakeFormFrame } from "./fake-form-frame.fixture.js";
import type { FakeWebViewContents } from "./fake-web-view-contents.fixture.js";

export class FakeFormPage {
  private readonly guest: FakeWebViewContents;
  public readonly frames: FakeFormFrame[] = [new FakeFormFrame("main", "load-1")];
  public onRead: () => void = () => undefined;

  public constructor(guest: FakeWebViewContents) {
    this.guest = guest;
    guest.debugger.replies.set("Page.getFrameTree", (_params, session) => Promise.resolve({ frameTree: this.describe(session ?? String.empty) }));
    guest.debugger.replies.set("Page.createIsolatedWorld", params => Promise.resolve({ executionContextId: this.frames.findIndex(t => t.id === Reflect.get(params, "frameId")) }));
    guest.debugger.replies.set("Runtime.evaluate", async params => {
      const frame = this.frames[Number(Reflect.get(params, "contextId"))];
      if (Reflect.get(params, "expression") === "noldovaFormsSettled()") {
        await frame?.settled;
        return { result: { value: {} } };
      }
      this.onRead();
      await frame?.answer;
      return frame === undefined || frame.state === null ? { exceptionDetails: {}, result: { type: "object" } } : { result: { value: { script: frame.script, state: frame.state, isUnsent: frame.isUnsent, isLost: frame.isLost } } };
    });
    this.count();
  }

  public get main(): FakeFormFrame {
    return this.frames[0] ?? new FakeFormFrame("none", "none");
  }

  public add(frame: FakeFormFrame): void {
    this.frames.push(frame);
    this.count();
  }

  private count(): void {
    this.guest.frames = this.frames.map((_, index) => index + 1);
  }

  private describe(session: string): object {
    const [root, ...children] = this.frames.filter(t => t.session === session).map(t => ({ frame: { id: t.id, loaderId: t.loader, url: "https://example.com/" } }));
    return children.length === 0 ? { ...root } : { ...root, childFrames: children };
  }
}
