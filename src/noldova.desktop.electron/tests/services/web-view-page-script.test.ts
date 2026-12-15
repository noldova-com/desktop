/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewPageScript } from "../../src/services/web-view-page-script.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPageScriptTests {
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";
  private static readonly REMOVE: string = "Page.removeScriptToEvaluateOnNewDocument";
  private static readonly NOT_SET: string = "Web view 4 loads a page without its module's script: ";

  private readonly logs: string[] = [];

  @TestMethod
  public async addsTheScriptAndRemovesItByItsIdentifierWhenDropped(): Promise<void> {
    const script = this.create();
    const guest = WebViewPageScriptTests.createGuest(() => Promise.resolve({ identifier: "first" }));

    script.add(guest, "void 0;");
    await yieldTurn();
    script.drop(guest);
    script.drop(guest);

    Assert.areEqual(JSON.stringify([
      { method: WebViewPageScriptTests.ADD, params: { source: "void 0;" } },
      { method: WebViewPageScriptTests.REMOVE, params: { identifier: "first" } }
    ]), JSON.stringify(guest.debugger.sent));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async removesAScriptDroppedBeforeItsIdentifierCameOnceItComes(): Promise<void> {
    const script = this.create();
    const added = Promise.withResolvers<unknown>();
    const guest = WebViewPageScriptTests.createGuest(() => added.promise);

    script.add(guest, "void 0;");
    script.drop(guest);
    const before = guest.debugger.methods().join(",");
    added.resolve({ identifier: "late" });
    await Condition.waitAsync(() => guest.debugger.sent.length === 2);

    Assert.areEqual(WebViewPageScriptTests.ADD, before);
    Assert.areEqual(JSON.stringify({ method: WebViewPageScriptTests.REMOVE, params: { identifier: "late" } }), JSON.stringify(guest.debugger.sent[1]));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async logsAScriptWhoseIdentifierIsNotAStringAndRemovesNothingForIt(): Promise<void> {
    const replies: unknown[] = [{ identifier: 7 }, null];
    const script = this.create();
    const guest = WebViewPageScriptTests.createGuest(() => Promise.resolve(replies.shift()));

    script.add(guest, "void 0;");
    await Condition.waitAsync(() => this.logs.length === 1);
    script.drop(guest);
    script.add(guest, "void 0;");
    await Condition.waitAsync(() => this.logs.length === 2);
    script.drop(guest);

    Assert.areEqual([WebViewPageScriptTests.ADD, WebViewPageScriptTests.ADD].join(","), guest.debugger.methods().join(","));
    Assert.areEqual([1, 2].map(() => `${WebViewPageScriptTests.NOT_SET}the engine gave it no identifier`).join("|"), this.logs.join("|"));
  }

  @TestMethod
  public async logsAnAddTheEngineRefuses(): Promise<void> {
    const script = this.create();
    const guest = WebViewPageScriptTests.createGuest(() => Promise.reject(new Error("The target closed.")));

    script.add(guest, "void 0;");
    await Condition.waitAsync(() => this.logs.length === 1);
    script.drop(guest);

    Assert.areEqual(WebViewPageScriptTests.ADD, guest.debugger.methods().join(","));
    Assert.areEqual(`${WebViewPageScriptTests.NOT_SET}Error: The target closed.`, this.logs.join("|"));
  }

  @TestMethod
  public async addsAgainOnRestoreOnlyAScriptTheEngineRefusedThatNothingReplaced(): Promise<void> {
    const script = this.create();
    const first = Promise.withResolvers<unknown>();
    const replies: (() => Promise<unknown>)[] = [() => first.promise, () => Promise.reject(new Error("refused")), () => Promise.resolve({ identifier: "kept" })];
    const guest = WebViewPageScriptTests.createGuest(() => replies.shift()?.() ?? Promise.resolve({}));

    script.add(guest, "void 0;");
    script.add(guest, "void 1;");
    first.reject(new Error("replaced"));
    await Condition.waitAsync(() => this.logs.length === 2);
    script.restore(guest, "void 2;");
    await yieldTurn();
    script.restore(guest, "void 3;");
    script.drop(guest);
    script.restore(guest, "void 4;");

    Assert.areEqual(JSON.stringify([
      { method: WebViewPageScriptTests.ADD, params: { source: "void 0;" } },
      { method: WebViewPageScriptTests.ADD, params: { source: "void 1;" } },
      { method: WebViewPageScriptTests.ADD, params: { source: "void 2;" } },
      { method: WebViewPageScriptTests.REMOVE, params: { identifier: "kept" } }
    ]), JSON.stringify(guest.debugger.sent));
    Assert.areEqual(`${WebViewPageScriptTests.NOT_SET}Error: refused|${WebViewPageScriptTests.NOT_SET}Error: replaced`, this.logs.join("|"));
  }

  @TestMethod
  public removesNothingWhenNothingWasAdded(): void {
    const guest = new FakeWebViewContents(5);

    this.create().drop(guest);

    Assert.areEqual(0, guest.debugger.sent.length);
  }

  private static createGuest(reply: () => Promise<unknown>): FakeWebViewContents {
    const guest = new FakeWebViewContents(5);
    guest.debugger.replies.set(WebViewPageScriptTests.ADD, reply);
    guest.debugger.replies.set(WebViewPageScriptTests.REMOVE, () => Promise.reject(new Error("No script.")));
    return guest;
  }

  private create(): WebViewPageScript {
    return new WebViewPageScript("4", t => this.logs.push(t));
  }
}
