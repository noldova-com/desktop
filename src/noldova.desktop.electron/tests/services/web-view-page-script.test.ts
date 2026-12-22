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
  public async givesTheSourceOfTheScriptThatIsSetAndNoneBeforeAfterAndOnceItFailed(): Promise<void> {
    const script = this.create();
    const guest = WebViewPageScriptTests.createGuest(() => Promise.resolve({ identifier: "first" }));
    const failing = WebViewPageScriptTests.createGuest(() => Promise.reject(new Error("The page has gone.")));
    const sources = [script.source];

    script.add(guest, "1;");
    await yieldTurn();
    sources.push(script.source);
    script.drop(guest);
    sources.push(script.source);
    script.add(failing, "2;");
    sources.push(script.source);
    await yieldTurn();
    sources.push(script.source);

    Assert.areEqual(JSON.stringify([null, "1;", null, "2;", null]), JSON.stringify(sources));
    Assert.areEqual(`${WebViewPageScriptTests.NOT_SET}Error: The page has gone.`, this.logs.join("|"));
  }

  @TestMethod
  public async keepsTheScriptThatIsSetAndPutsAnotherInItsPlace(): Promise<void> {
    const script = this.create();
    const guest = WebViewPageScriptTests.createGuest(() => Promise.resolve({ identifier: "first" }));

    script.ensure(guest, "1;");
    await yieldTurn();
    script.ensure(guest, "1;");
    script.ensure(guest, "2;");

    Assert.areEqual(JSON.stringify([
      { method: WebViewPageScriptTests.ADD, params: { source: "1;" } },
      { method: WebViewPageScriptTests.REMOVE, params: { identifier: "first" } },
      { method: WebViewPageScriptTests.ADD, params: { source: "2;" } }
    ]), JSON.stringify(guest.debugger.sent));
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
  public async ensuresAScriptByAddingOnlyOneThatIsMissingOrTheEngineRefused(): Promise<void> {
    const script = this.create();
    const first = Promise.withResolvers<unknown>();
    const replies: (() => Promise<unknown>)[] = [() => first.promise, () => Promise.reject(new Error("refused")), () => Promise.resolve({ identifier: "kept" }), () => Promise.resolve({ identifier: "new" })];
    const guest = WebViewPageScriptTests.createGuest(() => replies.shift()?.() ?? Promise.resolve({}));

    script.add(guest, "void 0;");
    script.add(guest, "void 1;");
    first.reject(new Error("replaced"));
    await Condition.waitAsync(() => this.logs.length === 2);
    const isRefused = script.isRefused;
    script.ensure(guest, "void 2;");
    await yieldTurn();
    script.ensure(guest, "void 2;");
    script.forget();
    script.ensure(guest, "void 4;");
    await yieldTurn();
    script.drop(guest);

    Assert.isTrue(isRefused);
    Assert.isFalse(script.isRefused);
    Assert.areEqual(JSON.stringify([
      { method: WebViewPageScriptTests.ADD, params: { source: "void 0;" } },
      { method: WebViewPageScriptTests.ADD, params: { source: "void 1;" } },
      { method: WebViewPageScriptTests.ADD, params: { source: "void 2;" } },
      { method: WebViewPageScriptTests.ADD, params: { source: "void 4;" } },
      { method: WebViewPageScriptTests.REMOVE, params: { identifier: "new" } }
    ]), JSON.stringify(guest.debugger.sent));
    Assert.areEqual(`${WebViewPageScriptTests.NOT_SET}Error: refused|${WebViewPageScriptTests.NOT_SET}Error: replaced`, this.logs.join("|"));
  }

  @TestMethod
  public async removesAgainOnlyWhatTheEngineRefusedToRemoveUntilItIsForgotten(): Promise<void> {
    const script = this.create();
    const guest = WebViewPageScriptTests.createGuest(() => Promise.resolve({ identifier: "left" }));
    const removes = (): number => guest.debugger.methods().filter(t => t === WebViewPageScriptTests.REMOVE).length;

    script.add(guest, "void 0;");
    await yieldTurn();
    script.drop(guest);
    await yieldTurn();
    const gone = script.hasLeftovers;
    guest.debugger.replies.set(WebViewPageScriptTests.REMOVE, () => Promise.reject(new Error("refused")));
    script.add(guest, "void 0;");
    await yieldTurn();
    script.drop(guest);
    const early = script.hasLeftovers;
    await yieldTurn();
    const kept = script.hasLeftovers;
    script.removeLeftovers(guest);
    script.forget();
    await yieldTurn();
    script.removeLeftovers(guest);

    Assert.areEqual("false,false,true,false", [gone, early, kept, script.hasLeftovers].join(","));
    Assert.areEqual(3, removes());
  }

  @TestMethod
  public async takesBackAScriptWantedAgainBeforeTheEngineNamedIt(): Promise<void> {
    const script = this.create();
    const named = Promise.withResolvers<unknown>();
    const replies: Promise<unknown>[] = [named.promise, Promise.resolve({ identifier: "other" })];
    const guest = WebViewPageScriptTests.createGuest(() => replies.shift() ?? Promise.resolve({}));
    const keeps = (source: string | null): string => [script.mayKeepAnother(source, () => true), script.mayKeepAnother(source, () => false)].join(",");

    const before = keeps(null);
    script.ensure(guest, "void 0;");
    const unanswered = [keeps("void 0;"), keeps("void 1;")].join(",");
    script.ensure(guest, "void 1;");
    await yieldTurn();
    const dropped = [keeps("void 0;"), keeps("void 1;")].join(",");
    script.ensure(guest, "void 0;");
    named.resolve({ identifier: "back" });
    await yieldTurn();
    const answered = keeps("void 1;");
    script.drop(guest);
    await yieldTurn();

    Assert.areEqual("false,false|false,false,true,false|false,false,true,false|false,false", [before, unanswered, dropped, answered].join("|"));
    Assert.areEqual(JSON.stringify([
      { method: WebViewPageScriptTests.ADD, params: { source: "void 0;" } },
      { method: WebViewPageScriptTests.ADD, params: { source: "void 1;" } },
      { method: WebViewPageScriptTests.REMOVE, params: { identifier: "other" } },
      { method: WebViewPageScriptTests.REMOVE, params: { identifier: "back" } }
    ]), JSON.stringify(guest.debugger.sent));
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
    guest.debugger.replies.set(WebViewPageScriptTests.REMOVE, () => Promise.reject(new Error("Script not found")));
    return guest;
  }

  private create(): WebViewPageScript {
    return new WebViewPageScript("4", t => this.logs.push(t));
  }
}
